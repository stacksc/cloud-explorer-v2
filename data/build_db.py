#!/usr/bin/env python3
"""Build cloud.db from the legacy Cloud Explorer data files.

Inputs (default: data/source/, checksums in data/source/SHA256SUMS):
  <src>/<provider>.json[.gz]                    CLI command trees
  <src>/<provider>_command_to_controls.jsonz    NIST control mappings + narratives (optional, gzip)

Usage:
  python data/build_db.py                       # reads data/source, writes data/cloud.db
"""
from __future__ import annotations

import argparse
import gzip
import sys
import json
import re
import sqlite3
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

PROVIDERS = {
    "aws": "Amazon Web Services",
    "az": "Microsoft Azure",
    "gcloud": "Google Cloud",
    "oci": "Oracle Cloud",
    "aliyun": "Alibaba Cloud",
    "ibmcloud": "IBM Cloud",
    "ovhai": "OVHcloud AI",
}

SCHEMA = """
PRAGMA journal_mode = OFF;
PRAGMA synchronous = OFF;

CREATE TABLE providers (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    command_count INTEGER NOT NULL DEFAULT 0,
    group_count   INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE commands (
    id          INTEGER PRIMARY KEY,
    provider    TEXT NOT NULL REFERENCES providers(id),
    path        TEXT NOT NULL,              -- space separated, without the CLI name: "s3 cp"
    name        TEXT NOT NULL,              -- last path segment: "cp"
    parent_id   INTEGER REFERENCES commands(id),
    depth       INTEGER NOT NULL,
    is_group    INTEGER NOT NULL,           -- 1 = has subcommands
    description TEXT NOT NULL DEFAULT '',
    child_count INTEGER NOT NULL DEFAULT 0,
    UNIQUE (provider, path)
);
CREATE INDEX idx_commands_parent ON commands(parent_id);

CREATE TABLE options (
    command_id INTEGER NOT NULL REFERENCES commands(id),
    name       TEXT NOT NULL,
    aliases    TEXT NOT NULL DEFAULT '',
    type       TEXT,
    required   INTEGER NOT NULL DEFAULT 0,
    help       TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_options_command ON options(command_id);

CREATE TABLE controls (
    id          TEXT PRIMARY KEY,           -- "AU-9"
    title       TEXT NOT NULL,
    family      TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE command_controls (
    command_id INTEGER NOT NULL REFERENCES commands(id),
    control_id TEXT NOT NULL REFERENCES controls(id),
    score      REAL,
    narrative  TEXT,
    confidence REAL,
    PRIMARY KEY (command_id, control_id)
);
CREATE INDEX idx_cc_control ON command_controls(control_id);

CREATE VIRTUAL TABLE commands_fts USING fts5(
    full_command, description, options,
    content='', tokenize='unicode61 tokenchars ''-_'''
);
"""

OPT_ALIAS_RE = re.compile(r"(?<!\S)(-{1,2}[\w][\w-]*)")


def clean_text(s) -> str:
    if not s or not isinstance(s, str):
        return ""
    return re.sub(r"\s+", " ", s).strip()


def parse_option(key: str, raw, fix=lambda s: s) -> dict:
    """Normalize option entries; e.g. az '--lock-type -t [Required]', gcloud '--project,'."""
    raw = raw if isinstance(raw, dict) else {}
    label = raw.get("name") or key
    required = bool(raw.get("required")) or "[Required]" in label
    flags = OPT_ALIAS_RE.findall(label.replace(",", " ")) or [key.strip(", ")]
    long_flags = [f for f in flags if f.startswith("--")]
    name = long_flags[0] if long_flags else flags[0]
    aliases = [f for f in flags if f != name]
    return {
        "name": name,
        "aliases": " ".join(dict.fromkeys(aliases)),
        "type": (raw.get("type") or None),
        "required": int(required),
        "help": fix(clean_text(raw.get("help"))),
    }


AZ_PREFIX_RE = re.compile(r"^Command\s+az\b[^:]*:\s*")


def node_description(node: dict, fix=lambda s: s) -> str:
    return AZ_PREFIX_RE.sub("", fix(clean_text(node.get("help") or node.get("description"))))


class Builder:
    def __init__(self, db: sqlite3.Connection, fixers: dict | None = None):
        self.db = db
        self.fixers = fixers or {}   # per-provider text repair, see repair_text.py
        self.next_id = 1

    def load_provider(self, provider: str, tree_path: Path, mapping_path: Path | None):
        opener = gzip.open if tree_path.suffix == ".gz" else open
        with opener(tree_path, "rt", encoding="utf-8") as f:
            data = json.load(f)
        root = data.get(provider) or next(iter(data.values()))

        mapping: dict = {}
        if mapping_path and mapping_path.exists():
            with gzip.open(mapping_path, "rt", encoding="utf-8") as f:
                mapping = json.load(f)

        fix = self.fixers.get(provider, lambda s: s)
        root_desc = node_description(root, fix)
        cmd_ids: dict[str, int] = {}
        cmd_rows, opt_rows, fts_rows = [], [], []

        def walk(node: dict, path: list[str], parent_id: int | None):
            subs = node.get("subcommands") or {}
            cid = self.next_id
            self.next_id += 1
            path_str = " ".join(path)
            desc = node_description(node, fix)
            if not desc and not subs:
                m = mapping.get(f"{provider}:{path_str}")
                if m and clean_text(m.get("description")) != root_desc:
                    desc = clean_text(m.get("description"))
            seen = set()
            opts = []
            for k, v in (node.get("options") or {}).items():
                o = parse_option(k, v, fix)
                if o["name"] in seen:
                    continue
                seen.add(o["name"])
                opts.append(o)
                opt_rows.append((cid, o["name"], o["aliases"], o["type"], o["required"], o["help"]))
            cmd_rows.append((cid, provider, path_str, path[-1] if path else provider,
                             parent_id, len(path), int(bool(subs)), desc, len(subs)))
            fts_rows.append((cid, f"{provider} {path_str}".strip(), desc,
                             " ".join(o["name"] for o in opts)))
            cmd_ids[path_str] = cid
            for name, child in subs.items():
                if isinstance(child, dict):
                    walk(child, path + [str(name)], cid)

        walk(root, [], None)

        self.db.executemany("INSERT INTO commands VALUES (?,?,?,?,?,?,?,?,?)", cmd_rows)
        self.db.executemany("INSERT INTO options VALUES (?,?,?,?,?,?)", opt_rows)
        self.db.executemany(
            "INSERT INTO commands_fts(rowid, full_command, description, options) VALUES (?,?,?,?)",
            fts_rows,
        )
        groups = sum(r[6] for r in cmd_rows)
        self.db.execute("INSERT INTO providers VALUES (?,?,?,?)",
                        (provider, PROVIDERS.get(provider, provider), len(cmd_rows) - groups, groups))

        # Control mappings
        ctl_rows, cc_rows, unmatched = {}, [], 0
        for key, entry in mapping.items():
            path_str = key.split(":", 1)[1] if ":" in key else key
            cid = cmd_ids.get(path_str)
            if cid is None:
                unmatched += 1
                continue
            for c in entry.get("matched_controls") or []:
                ctl_id = (c.get("norm_ids") or [None])[-1] or str(c.get("id", "")).upper()
                if not ctl_id:
                    continue
                ctl_id = ctl_id.upper()
                ctl_rows.setdefault(ctl_id, (ctl_id, clean_text(c.get("title")),
                                             clean_text(c.get("family")), clean_text(c.get("description"))))
                ai = c.get("ai_context") or {}
                cc_rows.append((cid, ctl_id, c.get("adjusted_score", c.get("match_score")),
                                clean_text(ai.get("narrative_seed")) or None, ai.get("confidence")))
        self.db.executemany("INSERT OR IGNORE INTO controls VALUES (?,?,?,?)", ctl_rows.values())
        self.db.executemany("INSERT OR IGNORE INTO command_controls VALUES (?,?,?,?,?)", cc_rows)

        print(f"  {provider:9s} commands={len(cmd_rows)-groups:6d} groups={groups:5d} "
              f"options={len(opt_rows):6d} mappings={len(cc_rows):6d} unmatched_keys={unmatched}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--src", type=Path, default=Path(__file__).parent / "source",
                    help="directory with <provider>.json[.gz] files (default: data/source)")
    ap.add_argument("--out", type=Path, default=Path(__file__).parent / "cloud.db")
    ap.add_argument("--no-controls", action="store_true", help="skip NIST control mappings")
    args = ap.parse_args()

    t0 = time.time()
    tmp = args.out.with_suffix(".db.tmp")
    tmp.unlink(missing_ok=True)
    db = sqlite3.connect(tmp)
    db.executescript(SCHEMA)
    fixers = {}
    if any((args.src / n).exists() for n in ("az.json.gz", "az.json")):
        from repair_text import AzureTextFixer      # Azure's source text lost " d", " e", " i", " q", " r", " u", " R"
        fixers["az"] = AzureTextFixer.from_sources(args.src)
    b = Builder(db, fixers)
    print(f"Building {args.out} from {args.src}")
    for provider in PROVIDERS:
        tree = next((t for t in (args.src / f"{provider}.json.gz", args.src / f"{provider}.json") if t.exists()),
                    args.src / f"{provider}.json.gz")
        if not tree.exists():
            print(f"  {provider:9s} skipped (no {tree.name})")
            continue
        mp = None if args.no_controls else args.src / f"{provider}_command_to_controls.jsonz"
        b.load_provider(provider, tree, mp)
    db.execute("INSERT INTO commands_fts(commands_fts) VALUES ('optimize')")
    db.commit()
    db.execute("VACUUM")
    db.close()
    tmp.replace(args.out)
    print(f"Done in {time.time()-t0:.1f}s, {args.out.stat().st_size/1e6:.1f} MB")


if __name__ == "__main__":
    main()
