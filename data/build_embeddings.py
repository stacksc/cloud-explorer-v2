#!/usr/bin/env python3
"""Build the semantic index (data/embeddings.npy) for every command in cloud.db.

Runs fully locally with a small open model (BAAI/bge-small-en-v1.5, ~67 MB, CPU only):
no API key and no per-request cost. Re-run after rebuilding cloud.db.

Usage:
  python data/build_embeddings.py
"""
from __future__ import annotations

import argparse
import json
import sqlite3
import time
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
MODEL_NAME = "BAAI/bge-small-en-v1.5"
PROVIDER_NAMES = {
    "aws": "AWS", "az": "Azure", "gcloud": "Google Cloud GCP", "oci": "Oracle Cloud OCI",
    "aliyun": "Alibaba Cloud", "ibmcloud": "IBM Cloud", "ovhai": "OVHcloud AI",
}


def command_text(provider: str, path: str, description: str, options: str | None) -> str:
    """What gets embedded: cloud name, the command words, its description and a few flag names."""
    words = path.replace("-", " ").replace("_", " ")
    opts = " ".join((options or "").split()[:12])
    # Short, focused text: long scraped flag dumps add noise and make embedding slow and memory-hungry.
    desc = description if not description.lstrip().startswith(("[", "--", "<")) else ""
    text = f"{PROVIDER_NAMES.get(provider, provider)} {provider} {path} ({words}): {desc[:300]}"
    return (f"{text} Options: {opts}" if opts else text)[:600]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--db", type=Path, default=HERE / "cloud.db")
    ap.add_argument("--out", type=Path, default=HERE / "embeddings.npy")
    ap.add_argument("--models", type=Path, default=HERE / "models", help="model cache directory")
    args = ap.parse_args()

    from fastembed import TextEmbedding

    db = sqlite3.connect(args.db)
    rows = db.execute(
        """SELECT c.id, c.provider, c.path, c.description,
                  (SELECT group_concat(name, ' ') FROM options o WHERE o.command_id = c.id)
           FROM commands c WHERE c.path != '' ORDER BY c.id"""
    ).fetchall()
    ids = np.array([r[0] for r in rows], dtype=np.int32)
    texts = [command_text(*r[1:]) for r in rows]

    t0 = time.time()
    model = TextEmbedding(MODEL_NAME, cache_dir=str(args.models))
    print(f"Embedding {len(texts):,} commands with {MODEL_NAME} (local CPU)…")
    vecs = np.zeros((len(texts), 384), dtype=np.float32)
    for i, v in enumerate(model.passage_embed(texts, batch_size=64)):
        vecs[i] = v
        if i and i % 5000 == 0:
            print(f"  {i:,} / {len(texts):,}  ({time.time() - t0:.0f}s)")
    vecs /= np.linalg.norm(vecs, axis=1, keepdims=True).clip(min=1e-9)

    tmp = args.out.with_suffix(".tmp.npy")
    np.save(tmp, vecs.astype(np.float16))
    tmp.replace(args.out)
    np.save(args.out.with_name("embeddings_ids.npy"), ids)
    args.out.with_name("embeddings_meta.json").write_text(
        json.dumps({"model": MODEL_NAME, "count": len(ids), "db_mtime": args.db.stat().st_mtime}, indent=2)
    )
    print(f"Done in {time.time() - t0:.0f}s → {args.out} ({args.out.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
