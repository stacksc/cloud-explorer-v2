"""Local semantic search: no external AI service, no API key, no per-request cost.

Commands are embedded offline by data/build_embeddings.py. At runtime we only embed the
question (~2 ms on CPU) and take a dot product against the in-memory matrix.
"""
from __future__ import annotations

import json
import os
import re
import sqlite3
import threading
from pathlib import Path

import numpy as np

DATA = Path(__file__).resolve().parent.parent / "data"
EMB_PATH = Path(os.getenv("CLOUD_EMBEDDINGS", DATA / "embeddings.npy"))
MODEL_DIR = Path(os.getenv("CLOUD_MODELS", DATA / "models"))

PROVIDER_ALIASES = {
    "aws": "aws", "amazon": "aws",
    "azure": "az", "az": "az", "microsoft": "az",
    "gcp": "gcloud", "gcloud": "gcloud", "google": "gcloud",
    "oci": "oci", "oracle": "oci",
    "alibaba": "aliyun", "aliyun": "aliyun", "alicloud": "aliyun",
    "ibm": "ibmcloud", "ibmcloud": "ibmcloud",
    "ovh": "ovhai", "ovhai": "ovhai", "ovhcloud": "ovhai",
}
CONTROL_ID_RE = re.compile(r"\b([A-Za-z]{2})-(\d{1,2})\b")
CLI_NAMES = {"aws", "az", "gcloud", "oci", "aliyun", "ibmcloud", "ovhai"}
CONTROL_INTENT_RE = re.compile(r"\b(nist|800-53|controls?|compliance|complian\w*|maps?|mapped|mapping|fedramp)\b", re.I)


def find_command_mention(q: str) -> tuple[str, list[str]] | None:
    """Find a literal CLI command in the question, e.g. "... maps to `aws s3 cp`?" -> ("aws", ["s3", "cp", ...]).

    Returns the CLI name and up to 8 following words; the caller resolves the longest real command prefix.
    """
    words = re.findall(r"[A-Za-z0-9][\w.-]*", q)
    for i, w in enumerate(words):
        if w.lower() in CLI_NAMES and i + 1 < len(words):
            return w.lower(), [x.strip(".") for x in words[i + 1 : i + 9]]
    return None


FOLLOWUP_RE = re.compile(r"\b(that|it|this|those|them|same|instead|these|there|one)\b", re.I)
# Words that carry no task of their own in a follow-up ("what about azure", "which controls apply to that").
GENERIC_WORDS = {"about", "same", "also", "too", "else", "instead", "then", "now", "and", "or", "nist", "control",
                 "map", "mapped", "mapping", "apply", "applie", "applies", "compliance", "800", "53", "relate",
                 "related", "relevant", "requirement", "one", "these", "those", "them", "there", "show", "tell",
                 "give", "list", "see", "look", "check", "equivalent", "version", "alternative"}


def has_control_intent(q: str) -> bool:
    return bool(CONTROL_INTENT_RE.search(q))
FILLER = re.compile(
    r"\b(how|do|does|i|me|my|we|our|can|could|to|the|a|an|in|on|of|at|by|from|into|with|using|for|what|which|"
    r"is|are|be|it|its|this|that|all|some|any|command|commands|cli|cloud|please|want|need|way)\b",
    re.I,
)

# Words people use for a task -> words that appear in CLI command names. Matching on command-name words
# lets "list-buckets" beat a command that only sounds similar.
SYNONYMS: dict[str, set[str]] = {
    "list": {"list", "ls", "describe", "show", "get"}, "show": {"show", "describe", "get", "list"},
    "view": {"show", "describe", "get", "list"}, "find": {"list", "search", "describe", "get"},
    "create": {"create", "new", "add", "make", "run", "launch", "provision"}, "make": {"create", "new"},
    "new": {"create", "new"}, "add": {"add", "create", "attach", "assign", "put"}, "launch": {"run", "create", "launch"},
    "start": {"start", "run", "enable"}, "stop": {"stop", "disable", "halt"}, "restart": {"restart", "reboot"},
    "take": {"create", "take"}, "store": {"create", "put", "set", "add", "store"}, "save": {"create", "put", "set", "save"},
    "upload": {"upload", "put", "cp", "copy"}, "download": {"download", "get", "cp", "copy"}, "copy": {"copy", "cp", "sync"},
    "update": {"update", "set", "modify", "change", "put"}, "change": {"update", "set", "modify", "change"},
    "delete": {"delete", "remove", "rm", "destroy", "rb"}, "remove": {"remove", "delete", "rm", "detach"},
    "bucket": {"bucket", "s3", "s3api", "container", "oss", "storage", "os"},
    "storage": {"storage", "s3", "s3api", "bucket", "blob", "os", "oss"},
    "vm": {"vm", "instance", "ec2", "compute", "server", "vs", "ecs"}, "virtual": {"vm", "instance", "virtual"},
    "machine": {"vm", "instance", "machine"}, "instance": {"instance", "vm", "ec2"}, "server": {"vm", "instance", "server"},
    "kubernetes": {"kubernetes", "k8s", "eks", "aks", "gke", "container", "ce", "oke", "cs", "ks"},
    "k8s": {"kubernetes", "k8s", "eks", "aks", "gke"}, "cluster": {"cluster"},
    "encrypt": {"encrypt", "encryption", "kms", "sse", "cmk"}, "encryption": {"encryption", "encrypt", "kms"},
    "disk": {"disk", "volume", "ebs", "bv"}, "volume": {"volume", "disk", "ebs", "bv"},
    "key": {"key", "kms", "keyvault", "vault"}, "rotate": {"rotate", "rotation"},
    "audit": {"audit", "trail", "cloudtrail", "actiontrail", "diagnostic"},
    "logging": {"logging", "log", "trail", "diagnostic"}, "log": {"log", "logging"},
    "enable": {"enable", "start", "create", "set", "update", "put"}, "disable": {"disable", "stop", "delete"},
    "access": {"access", "role", "iam", "policy", "permission", "binding", "assignment", "grant"},
    "permission": {"permission", "role", "iam", "policy", "grant"}, "role": {"role", "iam"},
    "user": {"user", "principal", "member"}, "admin": {"admin", "administrator", "role", "iam", "policy", "binding"},
    "project": {"project", "projects", "subscription", "account", "compartment"}, "give": {"add", "attach", "assign", "grant", "create"},
    "grant": {"grant", "add", "attach", "assign"}, "snapshot": {"snapshot", "backup"}, "backup": {"backup", "snapshot"},
    "dns": {"dns", "route53", "alidns", "record", "zone"}, "record": {"record", "recordset"},
    "network": {"network", "vpc", "vnet", "subnet"}, "firewall": {"firewall", "security", "nsg", "rule"},
    "database": {"database", "db", "rds", "sql"}, "function": {"function", "lambda", "fn", "fc"},
    "secret": {"secret", "secretsmanager", "keyvault", "vault"}, "image": {"image", "ami"},
    "container": {"container", "ecr", "acr", "registry"}, "registry": {"registry", "ecr", "acr", "cr", "artifact"},
    "queue": {"queue", "sqs", "pubsub", "topic"}, "certificate": {"certificate", "acm", "cert"},
    "running": set(), "ip": {"ip", "address", "eip"}, "address": {"address", "ip", "eip"},
}


def _norm(t: str) -> str:
    t = t.lower()
    return t[:-1] if len(t) > 3 and t.endswith("s") and not t.endswith("ss") else t


# Look synonyms up by the same normalized form used for command words ("kubernetes" -> "kubernete").
_SYN = {_norm(k): {_norm(x) for x in v} for k, v in SYNONYMS.items()}
PHRASES = [(re.compile(p, re.I), r) for p, r in [
    (r"\bvirtual machines?\b", "vm"), (r"\bk8s\b", "kubernetes"), (r"\bobject storage\b", "bucket"),
    (r"\baccess keys?\b", "accesskey key"), (r"\bip address(es)?\b", "ip"),
]]


def tokens(s: str) -> list[str]:
    """Split command words: "list-buckets", "ListBuckets", "s3api" -> list, bucket, s3api."""
    return [_norm(t) for t in re.findall(r"[A-Za-z0-9]+", re.sub(r"([a-z])([A-Z])", r"\1 \2", s or ""))]


class SemanticIndex:
    def __init__(self):
        self._lock = threading.Lock()
        self._loaded = False
        self.model = None
        self.ids: np.ndarray | None = None
        self.matrix: np.ndarray | None = None
        self.row_of: dict[int, int] = {}
        self.control_ids: list[str] = []
        self.control_matrix: np.ndarray | None = None

    @property
    def available(self) -> bool:
        return EMB_PATH.exists() and EMB_PATH.with_name("embeddings_ids.npy").exists()

    def load(self, db_path: Path):
        if self._loaded:
            return
        with self._lock:
            if self._loaded:
                return
            from fastembed import TextEmbedding

            meta = json.loads(EMB_PATH.with_name("embeddings_meta.json").read_text())
            self.model = TextEmbedding(meta["model"], cache_dir=str(MODEL_DIR))
            self.matrix = np.load(EMB_PATH).astype(np.float32)
            self.ids = np.load(EMB_PATH.with_name("embeddings_ids.npy"))
            self.row_of = {int(c): i for i, c in enumerate(self.ids)}
            self._load_words(db_path)
            # 320 NIST controls are small enough to embed at startup (~1 s).
            conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
            rows = conn.execute("SELECT id, title, family FROM controls WHERE withdrawn = 0 ORDER BY id").fetchall()
            conn.close()
            self.control_ids = [r[0] for r in rows]
            cm = np.array(list(self.model.passage_embed([f"{r[1]} ({r[2]})" for r in rows])), dtype=np.float32)
            self.control_matrix = cm / np.linalg.norm(cm, axis=1, keepdims=True).clip(min=1e-9)
            self._loaded = True

    def _load_words(self, db_path: Path):
        """Word index over command names and descriptions, aligned with the embedding rows."""
        conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
        info = {r[0]: r[1:] for r in conn.execute("SELECT id, provider, path, description, is_group FROM commands")}
        conn.close()
        n = len(self.ids)
        self.providers = np.empty(n, dtype=object)
        self.is_group = np.zeros(n, dtype=bool)
        self.path_len = np.zeros(n, dtype=np.int16)
        service_post: dict[str, list[int]] = {}
        path_post: dict[str, list[int]] = {}
        desc_post: dict[str, list[int]] = {}
        for row, cid in enumerate(self.ids):
            provider, path, desc, group = info[int(cid)]
            self.providers[row], self.is_group[row] = provider, bool(group)
            pt = set(tokens(path))
            self.path_len[row] = len(pt)
            for t in set(tokens(path.split(" ", 1)[0])):
                service_post.setdefault(t, []).append(row)
            for t in pt:
                path_post.setdefault(t, []).append(row)
            for t in set(tokens((desc or "")[:300])):
                desc_post.setdefault(t, []).append(row)
        self.path_post = {t: np.array(v, dtype=np.int32) for t, v in path_post.items()}
        self.desc_post = {t: np.array(v, dtype=np.int32) for t, v in desc_post.items()}
        self.service_post = {t: np.array(v, dtype=np.int32) for t, v in service_post.items()}
        self.rows_by_provider = {p: np.flatnonzero(self.providers == p) for p in set(self.providers)}

    def _coverage(self, term_sets: list[set[str]], postings: dict[str, np.ndarray]) -> np.ndarray:
        """Fraction of the question's terms that appear (directly or as a synonym) in each command."""
        hits = np.zeros(len(self.ids), dtype=np.float32)
        for ts in term_sets:
            mask = np.zeros(len(self.ids), dtype=bool)
            for t in ts:
                rows = postings.get(t)
                if rows is not None:
                    mask[rows] = True
            hits += mask
        return hits / max(len(term_sets), 1)

    def rank(self, text: str, providers: list[str]) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """Score every command: meaning similarity + how well its name/description words match the question,
        plus a small bonus when the service itself is what was asked about (ec2 for "instances").

        Returns (score, similarity, query vector); score/similarity are aligned with self.ids.
        """
        qv = self.embed_query(text)
        sims = self.matrix @ qv
        for rx, repl in PHRASES:
            text = rx.sub(repl, text)
        terms = [t for t in dict.fromkeys(tokens(text)) if _SYN.get(t) != set()]
        term_sets = [_SYN.get(t, set()) | {t} for t in terms]
        name_cov = self._coverage(term_sets, self.path_post)
        desc_cov = self._coverage(term_sets, self.desc_post)
        service_hit = self._coverage(term_sets, self.service_post) > 0
        # Words in the command name the question doesn't account for ("batch", "environment", "auto").
        matched = np.zeros(len(self.ids), dtype=np.int16)
        for t in set().union(*term_sets) if term_sets else ():
            rows = self.path_post.get(t)
            if rows is not None:
                matched[rows] += 1
        unmatched = np.minimum(np.maximum(0, self.path_len - matched), 5)
        score = sims + 0.22 * name_cov + 0.06 * desc_cov + 0.04 * service_hit - 0.02 * unmatched
        if providers:
            score = np.where(np.isin(self.providers, providers), score, -np.inf)
        return score, sims, qv

    def embed_query(self, q: str) -> np.ndarray:
        v = np.array(next(iter(self.model.query_embed([q]))), dtype=np.float32)
        return v / max(float(np.linalg.norm(v)), 1e-9)

    def command_scores(self, qv: np.ndarray) -> np.ndarray:
        return self.matrix @ qv

    def similar_to_command(self, command_id: int) -> np.ndarray | None:
        row = self.row_of.get(command_id)
        return None if row is None else self.matrix @ self.matrix[row]

    def top_controls(self, qv: np.ndarray, k: int = 3) -> list[tuple[str, float]]:
        sims = self.control_matrix @ qv
        idx = np.argsort(-sims)[:k]
        return [(self.control_ids[i], float(sims[i])) for i in idx]


INDEX = SemanticIndex()


def parse_question(q: str) -> tuple[str, list[str], list[str]]:
    """Split a question into (search text, clouds mentioned, NIST control ids mentioned)."""
    providers: list[str] = []
    for word in re.findall(r"[a-z]+", q.lower()):
        p = PROVIDER_ALIASES.get(word)
        if p and p not in providers:
            providers.append(p)
    controls = [f"{a.upper()}-{int(b)}" for a, b in CONTROL_ID_RE.findall(q)]
    text = q
    for alias in PROVIDER_ALIASES:
        text = re.sub(rf"\b{alias}\b", " ", text, flags=re.I)
    text = re.sub(r"\s+", " ", FILLER.sub(" ", text)).strip() or q
    return text, providers, controls
