"""Cloud Explorer API: browse and search cloud CLI commands across providers."""
from __future__ import annotations

import logging
import os
import re
import sqlite3
import threading
from contextlib import asynccontextmanager, contextmanager
from pathlib import Path

import numpy as np

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse

from api.models import (
    AskHit, AskResponse, CommandControls, CommandDetail, CommandSummary, Control, ControlBrief, ControlCommand,
    ControlFull, ControlMapping, MappedControl, Option, Provider, SearchHit, SearchResults,
)
from api.semantic import (
    CONTROL_ID_RE, FOLLOWUP_RE, GENERIC_WORDS, INDEX, find_command_mention, has_control_intent, parse_question, tokens,
)

CLOUD_LABELS = {"aws": "AWS", "az": "Azure", "gcloud": "Google Cloud", "oci": "Oracle Cloud",
                "aliyun": "Alibaba Cloud", "ibmcloud": "IBM Cloud", "ovhai": "OVHcloud AI"}

WEB_DIST = Path(os.getenv("WEB_DIST", Path(__file__).resolve().parent.parent / "web" / "dist"))
DB_PATH = Path(os.getenv("CLOUD_DB", Path(__file__).resolve().parent.parent / "data" / "cloud.db"))

log = logging.getLogger("cloud_explorer")


def _warm_up():
    """Load the Ask model and index in the background so the first question isn't slow."""
    if not INDEX.available:
        log.warning("Ask disabled: semantic index not found (run data/build_embeddings.py)")
        return
    try:
        INDEX.load(DB_PATH)
        log.info("Ask ready: %d commands indexed", len(INDEX.ids))
    except Exception:  # never take the site down because Ask failed to load
        log.exception("Ask failed to load")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if not DB_PATH.exists():
        log.error("Database not found at %s; run data/build_db.py", DB_PATH)
    if os.getenv("ASK_WARMUP", "1") == "1":
        threading.Thread(target=_warm_up, daemon=True).start()
    yield


app = FastAPI(title="Cloud Explorer API", version="2.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:5173").split(","),
    allow_methods=["GET"],
    allow_headers=["*"],
)


@contextmanager
def db():
    if not DB_PATH.exists():
        raise HTTPException(503, f"Database not found at {DB_PATH}; run data/build_db.py")
    conn = sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()


def _summary(r: sqlite3.Row) -> CommandSummary:
    return CommandSummary(
        id=r["id"], provider=r["provider"], path=r["path"], name=r["name"],
        full_command=f"{r['provider']} {r['path']}".strip(),
        is_group=bool(r["is_group"]), child_count=r["child_count"], description=r["description"],
    )


def _get_command(conn, provider: str, path: str) -> sqlite3.Row:
    path = " ".join(p for p in re.split(r"[\s/]+", path) if p)
    row = conn.execute("SELECT * FROM commands WHERE provider=? AND path=?", (provider, path)).fetchone()
    if not row:
        raise HTTPException(404, f"Command not found: {provider} {path}")
    return row


NIST_CPRT = "https://csrc.nist.gov/projects/cprt/catalog#/cprt/framework/version/SP_800_53_5_2_0/home?element={}"


def nist_url(control_id: str) -> str:
    """Official NIST SP 800-53 Rev. 5 catalog entry (Cybersecurity and Privacy Reference Tool)."""
    return NIST_CPRT.format(control_id.upper())


def control_text(c: sqlite3.Row) -> str:
    """The stored text starts with "ac-2 Account Management ..."; drop that echo of the id and title."""
    d = c["description"] or ""
    prefix = f"{c['id'].lower()} {c['title']}"
    return d[len(prefix):].strip() if d.lower().startswith(prefix.lower()) else d


def is_withdrawn(c: sqlite3.Row) -> bool:
    """Withdrawn status comes from the official NIST catalog (e.g. PL-6 was incorporated into PL-2)."""
    return bool(c["withdrawn"]) if "withdrawn" in c.keys() else len(control_text(c)) < 3


@app.get("/api/health")
def health():
    """Liveness for the host; also says whether Ask is built and loaded."""
    return {"ok": DB_PATH.exists(), "ask_available": INDEX.available, "ask_loaded": INDEX._loaded}


@app.get("/api/providers", response_model=list[Provider])
def providers():
    with db() as conn:
        rows = conn.execute("SELECT * FROM providers ORDER BY command_count DESC").fetchall()
        return [Provider(**dict(r)) for r in rows]


@app.get("/api/tree/{provider}", response_model=list[CommandSummary])
def tree(provider: str, path: str = ""):
    """Children of a node. Empty path returns the provider's top-level services."""
    with db() as conn:
        parent = _get_command(conn, provider, path)
        rows = conn.execute(
            "SELECT * FROM commands WHERE parent_id=? ORDER BY is_group DESC, name", (parent["id"],)
        ).fetchall()
        return [_summary(r) for r in rows]


@app.get("/api/commands/{provider}", response_model=CommandDetail)
@app.get("/api/commands/{provider}/{path:path}", response_model=CommandDetail)
def command(provider: str, path: str = ""):
    """Full detail for a command. Path segments are separated by '/', e.g. /api/commands/aws/s3/cp."""
    with db() as conn:
        row = _get_command(conn, provider, path)
        opts = conn.execute(
            "SELECT * FROM options WHERE command_id=? ORDER BY required DESC, name", (row["id"],)
        ).fetchall()
        children = conn.execute(
            "SELECT * FROM commands WHERE parent_id=? ORDER BY is_group DESC, name", (row["id"],)
        ).fetchall()
        ctls = conn.execute(
            """SELECT c.*, cc.score, cc.narrative, cc.confidence, cc.method, cc.reason, cc.rule_ids,
                      cc.reviewer, cc.review_note
               FROM command_controls cc JOIN controls c ON c.id = cc.control_id
               WHERE cc.command_id=? ORDER BY cc.rowid""", (row["id"],)
        ).fetchall()
        crumbs = []
        parts = row["path"].split(" ") if row["path"] else []
        for i in range(len(parts)):
            crumbs.append({"name": parts[i], "path": " ".join(parts[: i + 1])})
        return CommandDetail(
            **_summary(row).model_dump(),
            breadcrumbs=crumbs,
            options=[Option(name=o["name"], aliases=o["aliases"].split() if o["aliases"] else [],
                            type=o["type"], required=bool(o["required"]), help=o["help"]) for o in opts],
            subcommands=[_summary(c) for c in children],
            controls=[ControlMapping(id=c["id"], title=c["title"], family=c["family"],
                                     description=control_text(c), nist_url=nist_url(c["id"]),
                                     withdrawn=is_withdrawn(c), method=c["method"], reason=c["reason"],
                                     rule_ids=[r for r in c["rule_ids"].split(",") if r],
                                     reviewer=c["reviewer"], review_note=c["review_note"], score=c["score"], narrative=c["narrative"],
                                     confidence=c["confidence"]) for c in ctls],
        )


def _fts_query(q: str) -> str:
    """Turn free text into a safe FTS5 prefix query: 'list buck' -> "list"* "buck"*"""
    tokens = re.findall(r"[\w-]+", q.lower())
    return " ".join(f'"{t}"*' for t in tokens)


@app.get("/api/search", response_model=SearchResults)
def search(
    q: str = Query(..., min_length=1),
    provider: str | None = None,
    groups: bool = False,
    limit: int = Query(25, ge=1, le=100),
    offset: int = Query(0, ge=0),
):
    """Full-text search across command paths, descriptions and option names."""
    match = _fts_query(q)
    if not match:
        return SearchResults(query=q, total=0, hits=[], facets={})
    where = ["commands_fts MATCH ?"]
    params: list = [match]
    if provider:
        where.append("c.provider = ?")
        params.append(provider)
    if not groups:
        where.append("c.is_group = 0")
    sql_where = " AND ".join(where)
    with db() as conn:
        facet_where = " AND ".join(w for w in where if not w.startswith("c.provider"))
        facet_params = [p for p, w in zip(params, where) if not w.startswith("c.provider")]
        facets = dict(conn.execute(
            f"""SELECT c.provider, count(*) FROM commands_fts f JOIN commands c ON c.id = f.rowid
                WHERE {facet_where} GROUP BY c.provider""", facet_params,
        ).fetchall())
        total = conn.execute(
            f"SELECT count(*) FROM commands_fts f JOIN commands c ON c.id = f.rowid WHERE {sql_where}",
            params,
        ).fetchone()[0]
        # Weight: command path matters most, then description, then option names
        rows = conn.execute(
            f"""SELECT c.*, bm25(commands_fts, 10.0, 3.0, 1.0) AS rank
                FROM commands_fts f JOIN commands c ON c.id = f.rowid
                WHERE {sql_where} ORDER BY rank LIMIT ? OFFSET ?""",
            params + [limit, offset],
        ).fetchall()
        return SearchResults(query=q, total=total, facets=facets,
                             hits=[SearchHit(**_summary(r).model_dump(), rank=r["rank"]) for r in rows])


@app.get("/api/controls", response_model=list[Control])
def controls(family: str | None = None):
    with db() as conn:
        sql = """SELECT c.*, count(cc.command_id) AS command_count FROM controls c
                 LEFT JOIN command_controls cc ON cc.control_id = c.id"""
        params = []
        if family:
            sql += " WHERE c.family = ?"
            params.append(family)
        rows = conn.execute(sql + " GROUP BY c.id ORDER BY c.family, c.id", params).fetchall()
        return [Control(id=r["id"], title=r["title"], family=r["family"], description=control_text(r),
                        nist_url=nist_url(r["id"]), withdrawn=is_withdrawn(r), command_count=r["command_count"]) for r in rows]


@app.get("/api/controls/{control_id}", response_model=ControlFull)
def control(control_id: str, provider: str | None = None, limit: int = Query(100, ge=1, le=1000)):
    """A NIST control, how many commands map to it in each cloud, and the best-matching commands."""
    with db() as conn:
        c = conn.execute("SELECT * FROM controls WHERE id=?", (control_id.upper(),)).fetchone()
        if not c:
            raise HTTPException(404, f"Control not found: {control_id}")
        reviewed = conn.execute("SELECT count(*) FROM command_controls WHERE control_id=? AND method='reviewed'",
                                (c["id"],)).fetchone()[0]
        counts = dict(conn.execute(
            """SELECT cm.provider, count(*) FROM command_controls cc JOIN commands cm ON cm.id = cc.command_id
               WHERE cc.control_id=? GROUP BY cm.provider ORDER BY 2 DESC""", (c["id"],)).fetchall())
        # Scores are only comparable within one cloud, so for "all clouds" interleave each cloud's best:
        # every cloud's #1, then every cloud's #2, and so on.
        sql = """SELECT * FROM (
                   SELECT cm.*, cc.score,
                          row_number() OVER (PARTITION BY cm.provider ORDER BY cc.score DESC) AS rnk
                   FROM command_controls cc JOIN commands cm ON cm.id = cc.command_id
                   WHERE cc.control_id=? {provider_filter})
                 ORDER BY rnk, CASE provider WHEN 'aws' THEN 0 WHEN 'az' THEN 1 WHEN 'gcloud' THEN 2
                   WHEN 'oci' THEN 3 WHEN 'aliyun' THEN 4 WHEN 'ibmcloud' THEN 5 ELSE 6 END LIMIT ?"""
        params: list = [c["id"]]
        if provider:
            params.append(provider)
        rows = conn.execute(sql.format(provider_filter="AND cm.provider=?" if provider else ""),
                            params + [limit]).fetchall()
        return ControlFull(
            id=c["id"], title=c["title"], family=c["family"], description=control_text(c),
            guidance=c["guidance"], incorporated_into=c["incorporated_into"], reviewed_count=reviewed,
            nist_url=nist_url(c["id"]), withdrawn=is_withdrawn(c), command_count=sum(counts.values()), provider_counts=counts,
            commands=[ControlCommand(**_summary(r).model_dump(), score=r["score"]) for r in rows],
        )


# ───────────── Ask: local semantic + keyword retrieval, no external AI ─────────────

def _resolve_command(conn, provider: str, words: list[str]) -> sqlite3.Row | None:
    """Longest prefix of `words` that is a real command path ("s3 cp command" -> "s3 cp")."""
    for n in range(len(words), 0, -1):
        path = " ".join(words[:n])
        row = conn.execute("SELECT * FROM commands WHERE provider=? AND path=?", (provider, path)).fetchone() \
            or conn.execute("SELECT * FROM commands WHERE provider=? AND lower(path)=lower(?)", (provider, path)).fetchone()
        if row is not None:
            return row
    return None


def _strength(score: float) -> str:
    """Combined score = meaning similarity (≈0.5–0.85) + name-word match bonus (up to ≈0.28)."""
    return "strong" if score >= 1.0 else "good" if score >= 0.88 else "weak"


@app.get("/api/ask", response_model=AskResponse)
def ask(
    q: str = Query(..., min_length=2, max_length=300),
    related: int = Query(10, ge=0, le=30),
    ctx_topic: str | None = Query(None, max_length=300, description="previous answer's topic, for follow-ups"),
    ctx_commands: str | None = Query(None, max_length=2000, description="previous answer's commands, ';'-separated"),
    ctx_providers: str | None = Query(None, max_length=100),
    ctx_mode: str | None = Query(None, pattern="^(task|controls|control)$"),
):
    """Answer "how do I …" questions with the best-matching command in each cloud, "which NIST controls map to
    <command>?" questions with that command's mapped controls, and short follow-ups ("what about azure?",
    "which controls apply to that?") using the previous answer passed in the ctx_* parameters.

    Scores every command by meaning (local embedding model) plus how well the words in its name match
    the question (with a small synonym list). Runs entirely on this server.
    """
    if not INDEX.available:
        raise HTTPException(503, "Semantic index not built; run data/build_embeddings.py")
    INDEX.load(DB_PATH)
    text, providers, control_ids = parse_question(q)
    control_intent = has_control_intent(q)

    # "Which commands map to AC-12?" — the reverse direction: list the commands mapped to that control.
    named = find_command_mention(q)
    if named is not None:
        with db() as conn:
            named = _resolve_command(conn, *named)
    bare = not [t for t in tokens(CONTROL_ID_RE.sub(" ", text)) if t not in GENERIC_WORDS]  # "what about AC-3"
    if control_ids and named is None and (control_intent or bare or ctx_mode == "control"):
        if not providers and ctx_mode == "control" and ctx_providers:
            providers = [p for p in ctx_providers.split(",") if p in CLOUD_LABELS]
        detail = control(control_ids[0], providers[0] if len(providers) == 1 else None, 30)
        where = f" in {CLOUD_LABELS[providers[0]]}" if len(providers) == 1 else ""
        if detail.commands:
            summary = (f"{detail.id} ({detail.title}) has {detail.command_count:,} mapped command"
                       f"{'s' if detail.command_count != 1 else ''}{' across clouds' if not where else ''}"
                       f"; the best matches{where} are below.")
        else:
            summary = f"No commands are mapped to {detail.id} ({detail.title}){where}."
        return AskResponse(question=q, search_text=q, providers=providers, best=[], related=[], controls=[],
                           control_commands=detail, mode="control", topic=q, summary=summary)

    # "Which NIST control maps to aws s3 cp?" — a literal command in the question.
    interpreted = None
    content = [t for t in tokens(text) if t not in GENERIC_WORDS]
    has_ctx = bool(ctx_topic or ctx_commands)
    is_followup = has_ctx and not control_ids and (not content or bool(FOLLOWUP_RE.search(q)))

    mentioned = None
    if (m := find_command_mention(q)) is not None:
        with db() as conn:
            mentioned = _resolve_command(conn, *m)
    elif is_followup:
        prev = [c.strip() for c in (ctx_commands or "").split(";") if c.strip()]
        wants_controls = control_intent or (ctx_mode == "controls" and not content)
        if wants_controls:
            pick = next((c for c in prev if c.split(" ", 1)[0] in providers), None) if providers else (prev[:1] or [None])[0]
            if pick is None and providers and ctx_topic:
                # Named a cloud the previous answer didn't cover: find the task there first.
                s_, _, _ = INDEX.rank(ctx_topic, providers)
                s_ = np.where(INDEX.is_group, -np.inf, s_)
                if np.isfinite(s_.max()):
                    with db() as conn:
                        r = conn.execute("SELECT provider, path FROM commands WHERE id=?",
                                         (int(INDEX.ids[int(np.argmax(s_))]),)).fetchone()
                    pick = f"{r['provider']} {r['path']}"
            if pick:
                cli, _, path = pick.partition(" ")
                with db() as conn:
                    mentioned = _resolve_command(conn, cli, path.split())
                if mentioned is not None:
                    control_intent = True
                    interpreted = f"NIST controls for {pick}"
        if mentioned is None and ctx_topic:
            text = " ".join([ctx_topic, *content]).strip()
            providers = providers or [p for p in (ctx_providers or "").split(",") if p in CLOUD_LABELS]
            where = f" in {', '.join(CLOUD_LABELS[p] for p in providers)}" if providers else ""
            interpreted = f"“{text}”{where}"
    if mentioned is not None:
        # Rank on the command itself, so the other clouds' equivalents show instead of noise from
        # "nist control maps to".
        # Path words are cloud-specific ("s3 cp"), so match the other clouds on what the command does.
        desc = mentioned["description"] or ""
        desc = desc[:120] if desc and not desc.lstrip().startswith(("[", "--")) else ""
        words = " ".join(mentioned["path"].replace("-", " ").split()[1:])  # drop the service name ("eks")
        text = f"{words} {desc}".strip()
        providers = [p for p in INDEX.rows_by_provider if p != mentioned["provider"]]

    score, sims, qv = INDEX.rank(text, providers)
    if mentioned is not None and (row := INDEX.row_of.get(mentioned["id"])) is not None:
        score[row] = -np.inf  # don't list the asked-about command as its own equivalent
    leaf_score = np.where(INDEX.is_group, -np.inf, score)

    # Best leaf command in each cloud; drop clouds whose best is only a loose match.
    best_rows = []
    for p, rows in INDEX.rows_by_provider.items():
        r = rows[int(np.argmax(leaf_score[rows]))]
        if np.isfinite(leaf_score[r]):
            best_rows.append(int(r))
    best_rows.sort(key=lambda r: -score[r])
    if mentioned is not None:
        best_rows = best_rows[:4]  # equivalents of a named command: top clouds, labels stay honest
    else:
        strong_enough = [r for r in best_rows if _strength(float(score[r])) != "weak"]
        best_rows = strong_enough or best_rows[:1]
    exclude = set(best_rows)
    related_rows = [int(r) for r in np.argsort(-score)[: related + len(best_rows) + 5]
                    if int(r) not in exclude and np.isfinite(score[r])][:related]

    with db() as conn:
        wanted = [int(INDEX.ids[r]) for r in best_rows + related_rows]
        rows = {r["id"]: r for r in conn.execute(
            f"SELECT * FROM commands WHERE id IN ({','.join('?' * len(wanted))})", wanted).fetchall()} if wanted else {}

        def hit(row: int) -> AskHit:
            cid = int(INDEX.ids[row])
            return AskHit(**_summary(rows[cid]).model_dump(), similarity=round(float(sims[row]), 3),
                          strength=_strength(float(score[row])))

        best = [hit(r) for r in best_rows]
        rel = [hit(r) for r in related_rows]

        ctl_rows = []
        for cid in dict.fromkeys(control_ids):
            r = conn.execute("SELECT * FROM controls WHERE id=?", (cid,)).fetchone()
            if r:
                ctl_rows.append((r, None))
        # An explicit control question always gets suggestions; otherwise only close matches. A named command
        # gets only its rule-mapped controls: similarity guesses for it were often wrong ("control plane" -> PE-5).
        k, cutoff = (5, 0.0) if control_intent and mentioned is None else (3, 0.72)
        for cid, sim in INDEX.top_controls(qv, k=k + 3):
            if len(ctl_rows) >= k + len(control_ids):
                break
            if sim >= cutoff and all(cid != r["id"] for r, _ in ctl_rows):
                r = conn.execute("SELECT * FROM controls WHERE id=?", (cid,)).fetchone()
                if not is_withdrawn(r):
                    ctl_rows.append((r, round(sim, 3)))
        controls_out = [ControlBrief(id=r["id"], title=r["title"], family=r["family"], nist_url=nist_url(r["id"]),
                                     withdrawn=is_withdrawn(r), similarity=sim) for r, sim in ctl_rows]

        command_controls = None
        if mentioned is not None:
            mapped = conn.execute(
                """SELECT c.*, cc.narrative, cc.method, cc.reason FROM command_controls cc
                   JOIN controls c ON c.id = cc.control_id WHERE cc.command_id=? ORDER BY cc.rowid""",
                (mentioned["id"],)).fetchall()
            command_controls = CommandControls(
                command=_summary(mentioned),
                controls=[MappedControl(id=c["id"], title=c["title"], family=c["family"], nist_url=nist_url(c["id"]),
                                        withdrawn=is_withdrawn(c), rank=i + 1, method=c["method"],
                                        reason=c["reason"], narrative=c["narrative"])
                          for i, c in enumerate(mapped)],
            )
            controls_out = [c for c in controls_out if c.id in set(control_ids)]  # mapped list replaces guesses

    mode = "controls" if command_controls is not None else "task"
    topic = text
    summary = _summarize(mode, command_controls, best, providers, controls_out, topic)
    return AskResponse(question=q, search_text=text, providers=providers, best=best, related=rel,
                       command_controls=command_controls, controls=controls_out, mode=mode, topic=topic,
                       summary=summary, interpreted_as=interpreted)


def _summarize(mode, cc, best, providers, controls, topic) -> str:
    """One plain sentence assembled from the results (no language model involved)."""
    def ctl_list(items):
        names = [f"{c.id} {c.title}" for c in items[:3]]
        more = f" and {len(items) - 3} more" if len(items) > 3 else ""
        return ", ".join(names) + more

    if mode == "controls":
        cmd = cc.command.full_command
        if cc.command.is_group:
            return f"`{cmd}` is a command group. Controls are mapped to the individual commands inside it."
        if not cc.controls:
            return f"No mapping rule covers `{cmd}`, so no NIST control is claimed for it."
        n = len(cc.controls)
        reviewed = sum(c.method == "reviewed" for c in cc.controls)
        status = "all reviewed" if reviewed == n else "none reviewed yet" if not reviewed else f"{reviewed} reviewed"
        return f"`{cmd}` maps to {n} NIST control{'s' if n > 1 else ''}: {ctl_list(cc.controls)} ({status})."
    if not best:
        return "I couldn't find a close match. Try describing the task with different words."
    if len(providers) == 1:
        s = f"In {CLOUD_LABELS.get(providers[0], providers[0])}, the closest command is `{best[0].full_command}`."
    else:
        s = f"The closest commands come from {len(best)} cloud{'s' if len(best) > 1 else ''}; the top match is `{best[0].full_command}`."
    if controls:
        s += f" Related NIST controls: {', '.join(c.id for c in controls[:4])}."
    return s


# ───────────── Frontend (built web/dist), registered last so /api wins ─────────────
_ASSET_CACHE = {"Cache-Control": "public, max-age=31536000, immutable"}
_PAGE_CACHE = {"Cache-Control": "no-cache"}  # may be stored, but must be checked with the server before each use (a cheap 304 when unchanged)


@app.get("/{full_path:path}", include_in_schema=False)
def spa(full_path: str):
    if full_path.startswith("api/"):
        raise HTTPException(404)
    index = WEB_DIST / "index.html"
    if not index.exists():
        return RedirectResponse("/docs")
    candidate = (WEB_DIST / full_path).resolve()
    if full_path and candidate.is_file() and WEB_DIST.resolve() in candidate.parents:
        # Vite names files under /assets by content hash, so they never change and can be kept for a year. Everything else
        # (the page itself, icons) must be re-checked every time, or a visitor can keep seeing an old copy of the app after a deploy.
        return FileResponse(candidate, headers=_ASSET_CACHE if full_path.startswith("assets/") else _PAGE_CACHE)
    return FileResponse(index, headers=_PAGE_CACHE)
