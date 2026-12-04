#!/usr/bin/env python3
"""Rebuild NIST SP 800-53 Rev. 5 controls and command→control mappings in cloud.db.

Replaces v1's text-similarity guesses with:
  1. the official NIST OSCAL catalog (full statements, parameters, withdrawn status)
  2. explicit, reviewable rules (data/source/control_rules.toml) — a command no rule matches gets no control
  3. human review decisions (data/source/control_reviews.csv) applied on top

Local only: the embedding model is used just to order a command's rule-chosen controls.

Run after build_db.py and build_embeddings.py:
  python data/build_controls.py
"""
from __future__ import annotations

import argparse
import csv
import gzip
import json
import re
import sqlite3
import sys
import time
import tomllib
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
SRC = HERE / "source"
MAX_PER_COMMAND = 6

SCHEMA = """
DROP TABLE IF EXISTS command_controls;
DROP TABLE IF EXISTS controls;
CREATE TABLE controls (
    id                TEXT PRIMARY KEY,   -- "AC-2"
    title             TEXT NOT NULL,
    family            TEXT NOT NULL,
    description       TEXT NOT NULL,      -- control statement, organization-defined values shown as [Assignment: …]
    guidance          TEXT NOT NULL DEFAULT '',
    withdrawn         INTEGER NOT NULL DEFAULT 0,
    incorporated_into TEXT NOT NULL DEFAULT ''   -- for withdrawn controls, e.g. "PL-2"
);
CREATE TABLE command_controls (
    command_id  INTEGER NOT NULL REFERENCES commands(id),
    control_id  TEXT NOT NULL REFERENCES controls(id),
    score       REAL,                 -- similarity of command and control text, used only for ordering
    method      TEXT NOT NULL,        -- "rule" | "reviewed"
    rule_ids    TEXT NOT NULL DEFAULT '',
    reason      TEXT NOT NULL DEFAULT '',
    reviewer    TEXT,
    review_note TEXT,
    narrative   TEXT,                 -- v1 AI note, kept only where v1 matched the same pair
    confidence  REAL,
    PRIMARY KEY (command_id, control_id)
);
CREATE INDEX idx_cc_control ON command_controls(control_id);
"""


# ───────────────────────── NIST catalog ─────────────────────────

def _upper_id(oscal_id: str) -> str:
    return oscal_id.upper()


def _param_text(p: dict) -> str:
    if "select" in p:
        choices = [c for c in p["select"].get("choice", [])]
        how = "one or more" if p["select"].get("how-many") == "one-or-more" else "one"
        return f"[Selection ({how}): {'; '.join(choices)}]"
    label = p.get("label") or (p.get("guidelines") or [{}])[0].get("prose", "value")
    return f"[Assignment: organization-defined {label}]"


def _render(parts: list[dict], params: dict[str, str], depth: int = 0) -> list[str]:
    out = []
    for part in parts:
        label = next((pr["value"] for pr in part.get("props", []) if pr.get("name") == "label"), "")
        prose = part.get("prose", "")
        prose = re.sub(r"\{\{\s*insert:\s*param,\s*([\w.-]+)\s*\}\}", lambda m: params.get(m.group(1), "[…]"), prose)
        if prose:
            out.append(("  " * depth) + (f"{label} " if label else "") + prose)
        out.extend(_render(part.get("parts", []), params, depth + 1))
    return out


def load_catalog(path: Path) -> list[dict]:
    with gzip.open(path, "rt", encoding="utf-8") as f:
        cat = json.load(f)["catalog"]
    controls = []
    for group in cat["groups"]:
        for c in group.get("controls", []):
            params = {p["id"]: _param_text(p) for p in c.get("params", [])}
            # Parameters can nest (a parameter's label references another); resolve one level.
            params = {k: re.sub(r"\{\{\s*insert:\s*param,\s*([\w.-]+)\s*\}\}", lambda m: params.get(m.group(1), "[…]"), v)
                      for k, v in params.items()}
            statement = next((p for p in c.get("parts", []) if p["name"] == "statement"), None)
            guidance = next((p for p in c.get("parts", []) if p["name"] == "guidance"), None)
            withdrawn = any(p.get("name") == "status" and p.get("value") == "withdrawn" for p in c.get("props", []))
            moved = [l["href"].lstrip("#") for l in c.get("links", [])
                     if l.get("rel") in ("incorporated-into", "moved-to")]
            controls.append({
                "id": _upper_id(c["id"]),
                "title": c["title"],
                "family": group["title"],
                "description": "\n".join(_render([statement], params)) if statement else "",
                "guidance": (guidance or {}).get("prose", ""),
                "withdrawn": withdrawn,
                "incorporated_into": ", ".join(_upper_id(m) for m in moved if "." not in m),
            })
    return controls


# ───────────────────────── Rules ─────────────────────────

def _norm(t: str) -> str:
    t = t.lower()
    return t[:-1] if len(t) > 3 and t.endswith("s") and not t.endswith("ss") else t


def tokens(s: str) -> set[str]:
    """"authorize-security-group-ingress" / "CreateUser" -> {authorize, security, group, ingress} / {create, user}"""
    return {_norm(t) for t in re.findall(r"[A-Za-z0-9]+", re.sub(r"([a-z])([A-Z])", r"\1 \2", s or ""))}


def _alts(spec: str, verbs: dict[str, set[str]]) -> set[str]:
    out: set[str] = set()
    for a in spec.split("|"):
        a = a.strip()
        if a.startswith("@"):
            out |= verbs[a[1:]]
        elif a:
            out.add(_norm(a))
    return out


def load_rules(path: Path) -> list[dict]:
    raw = tomllib.loads(path.read_text())
    verbs = {k: {_norm(v) for v in s.split("|")} for k, s in raw.get("verbs", {}).items()}
    rules = []
    for r in raw["rule"]:
        rules.append({
            "id": r["id"],
            "reason": r["reason"],
            "controls": [c.upper() for c in r["controls"]],
            "words": [_alts(w, verbs) for w in r["words"]],
            "not": _alts(r.get("not", ""), verbs),
            "services": _alts(r.get("services", ""), verbs),
            "providers": set(r.get("providers", [])),
        })
    return rules


def match_rules(provider: str, path: str, rules: list[dict]) -> list[dict]:
    toks = tokens(path)
    service = tokens(path.split(" ", 1)[0])
    hits = []
    for r in rules:
        if r["providers"] and provider not in r["providers"]:
            continue
        if r["services"] and not (service & r["services"]):
            continue
        if r["not"] & toks:
            continue
        if all(toks & alts for alts in r["words"]):
            hits.append(r)
    return hits


# ───────────────────────── Build ─────────────────────────

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--db", type=Path, default=HERE / "cloud.db")
    ap.add_argument("--catalog", type=Path, default=SRC / "NIST_SP-800-53_rev5_catalog.json.gz")
    ap.add_argument("--rules", type=Path, default=SRC / "control_rules.toml")
    ap.add_argument("--reviews", type=Path, default=SRC / "control_reviews.csv")
    ap.add_argument("--models", type=Path, default=HERE / "models")
    args = ap.parse_args()
    t0 = time.time()

    controls = load_catalog(args.catalog)
    by_id = {c["id"]: c for c in controls}
    rules = load_rules(args.rules)
    unknown = {cid for r in rules for cid in r["controls"]} - set(by_id)
    if unknown:
        sys.exit(f"Rules reference unknown controls: {sorted(unknown)}")
    withdrawn_used = {cid for r in rules for cid in r["controls"] if by_id[cid]["withdrawn"]}
    if withdrawn_used:
        sys.exit(f"Rules reference withdrawn controls: {sorted(withdrawn_used)}")

    db = sqlite3.connect(args.db)
    db.row_factory = sqlite3.Row
    # Keep v1 AI notes for pairs that the new rules also produce.
    v1_notes = {}
    if db.execute("SELECT 1 FROM sqlite_master WHERE name='command_controls'").fetchone():
        cols = {r[1] for r in db.execute("PRAGMA table_info(command_controls)")}
        if "narrative" in cols:
            for r in db.execute("SELECT command_id, control_id, narrative, confidence FROM command_controls "
                                "WHERE narrative IS NOT NULL"):
                v1_notes[(r[0], r[1])] = (r[2], r[3])

    commands = db.execute("SELECT id, provider, path, description FROM commands WHERE is_group = 0").fetchall()

    # Similarity for ordering: command embeddings already built; embed control title + statement.
    emb_path = HERE / "embeddings.npy"
    sims_for = None
    if emb_path.exists():
        from fastembed import TextEmbedding
        meta = json.loads((HERE / "embeddings_meta.json").read_text())
        matrix = np.load(emb_path).astype(np.float32)
        row_of = {int(c): i for i, c in enumerate(np.load(HERE / "embeddings_ids.npy"))}
        model = TextEmbedding(meta["model"], cache_dir=str(args.models))
        ctl_ids = [c["id"] for c in controls]
        cm = np.array(list(model.passage_embed([f"{c['title']}. {c['description'][:600]}" for c in controls])), dtype=np.float32)
        cm /= np.linalg.norm(cm, axis=1, keepdims=True).clip(min=1e-9)
        col_of = {cid: i for i, cid in enumerate(ctl_ids)}

        def sims_for(command_id: int, cids: list[str]) -> dict[str, float]:
            row = row_of.get(command_id)
            if row is None:
                return {c: 0.0 for c in cids}
            v = matrix[row]
            return {c: float(cm[col_of[c]] @ v) for c in cids}
    else:
        print("  (embeddings.npy missing: mapped controls will be ordered by rule only)")

    mappings: dict[tuple[int, str], dict] = {}
    rule_hits = Counter()
    for cmd in commands:
        hits = match_rules(cmd["provider"], cmd["path"], rules)
        if not hits:
            continue
        per_control: dict[str, list[dict]] = defaultdict(list)
        for r in hits:
            rule_hits[r["id"]] += 1
            for cid in r["controls"]:
                per_control[cid].append(r)
        sims = sims_for(cmd["id"], list(per_control)) if sims_for else {c: 0.0 for c in per_control}
        ranked = sorted(per_control, key=lambda c: (-len(per_control[c]), -sims[c]))[:MAX_PER_COMMAND]
        for cid in ranked:
            rs = per_control[cid]
            note, conf = v1_notes.get((cmd["id"], cid), (None, None))
            mappings[(cmd["id"], cid)] = {
                "score": round(sims[cid], 4), "method": "rule",
                "rule_ids": ",".join(r["id"] for r in rs), "reason": "; ".join(dict.fromkeys(r["reason"] for r in rs)),
                "reviewer": None, "review_note": None, "narrative": note, "confidence": conf,
            }

    # Human review decisions win over rules.
    cmd_id = {(r["provider"], r["path"]): r["id"] for r in commands}
    accepted = rejected = 0
    if args.reviews.exists():
        with args.reviews.open(newline="") as f:
            for row in csv.DictReader(line for line in f if not line.startswith("#")):
                key = (row["provider"].strip(), row["command"].strip())
                cid_ = row["control"].strip().upper()
                if key not in cmd_id or cid_ not in by_id:
                    sys.exit(f"control_reviews.csv: unknown command or control: {row}")
                k = (cmd_id[key], cid_)
                if row["decision"].strip().lower() == "reject":
                    mappings.pop(k, None)
                    rejected += 1
                else:
                    m = mappings.get(k) or {"score": None, "rule_ids": "", "reason": "", "narrative": None, "confidence": None}
                    m.update(method="reviewed", reviewer=row.get("reviewer") or None, review_note=row.get("note") or None)
                    mappings[k] = m
                    accepted += 1

    db.executescript(SCHEMA)
    db.executemany("INSERT INTO controls VALUES (?,?,?,?,?,?,?)",
                   [(c["id"], c["title"], c["family"], c["description"], c["guidance"], int(c["withdrawn"]),
                     c["incorporated_into"]) for c in controls])
    db.executemany("INSERT INTO command_controls VALUES (?,?,?,?,?,?,?,?,?,?)",
                   [(k[0], k[1], m["score"], m["method"], m["rule_ids"], m["reason"], m["reviewer"],
                     m["review_note"], m["narrative"], m["confidence"]) for k, m in mappings.items()])
    db.commit()

    mapped_cmds = len({k[0] for k in mappings})
    print(f"Controls: {len(controls)} ({sum(c['withdrawn'] for c in controls)} withdrawn) from {args.catalog.name}")
    print(f"Rules: {len(rules)}; mapped {mapped_cmds:,} of {len(commands):,} commands "
          f"({mapped_cmds / len(commands):.0%}), {len(mappings):,} mappings; reviews: {accepted} accepted, {rejected} rejected")
    print("Most-used rules:", ", ".join(f"{r}={n:,}" for r, n in rule_hits.most_common(8)))
    unused = [r["id"] for r in rules if not rule_hits[r["id"]]]
    if unused:
        print("Rules that matched nothing:", ", ".join(unused))
    print(f"Done in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
