import { ArrowUp, ChevronDown, Cpu, ExternalLink, Loader2, MessageCircleQuestion, RotateCcw, ShieldCheck, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { api, commandHref, type AskHit, type AskResponse, type Strength } from "../lib/api";
import { meta } from "../lib/providers";
import { Badge, CopyButton, ProviderMark } from "./ui";

const SUGGESTIONS = [
  "list storage buckets",
  "create a kubernetes cluster",
  "rotate an encryption key",
  "enable audit logging",
  "give a user access to a resource",
  "take a snapshot of a disk in azure",
  "what NIST controls map to aws iam create-user",
  "what commands in az map to AC-12",
];

const FOLLOW_UPS = ["what about in azure?", "which NIST controls apply to that?", "and in gcp?"];

interface Entry {
  id: number;
  q: string;
  data?: AskResponse;
  error?: string;
}

const STRENGTH: Record<Strength, { label: string; cls: string }> = {
  strong: { label: "Strong match", cls: "bg-emerald-500" },
  good: { label: "Good match", cls: "bg-amber-400" },
  weak: { label: "Loose match", cls: "bg-zinc-400" },
};

export function AskPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  useEffect(() => {
    if (open) requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [entries]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const ask = async (question: string) => {
    const text = question.trim();
    if (!text || busy) return;
    const id = nextId.current++;
    setEntries((e) => [...e, { id, q: text }]);
    setQ("");
    setBusy(true);
    try {
      const prev = [...entries].reverse().find((x) => x.data)?.data;
      const data = await api.ask(text, prev);
      setEntries((e) => e.map((x) => (x.id === id ? { ...x, data } : x)));
    } catch (err) {
      setEntries((e) => e.map((x) => (x.id === id ? { ...x, error: err instanceof Error ? err.message : String(err) } : x)));
    } finally {
      setBusy(false);
    }
  };

  const onNavigate = () => {
    if (window.innerWidth < 1024) onClose();
  };

  return (
    <div className={`fixed inset-0 z-40 ${open ? "" : "pointer-events-none"}`} aria-hidden={!open}>
      <div
        className={`absolute inset-0 bg-zinc-950/30 backdrop-blur-[1px] transition-opacity lg:hidden ${open ? "opacity-100" : "opacity-0"}`}
        onClick={onClose}
      />
      <aside
        role="dialog"
        aria-label="Ask Cloud Explorer"
        className={`absolute inset-y-0 right-0 flex w-full max-w-xl flex-col border-l border-zinc-200 bg-white shadow-2xl shadow-zinc-950/20 transition-transform duration-300 dark:border-zinc-800 dark:bg-zinc-950 ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-zinc-200 px-4 dark:border-zinc-800">
          <MessageCircleQuestion className="size-5 text-sky-500" />
          <h2 className="font-semibold">Ask</h2>
          <span className="hidden items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 sm:inline-flex dark:bg-emerald-500/10 dark:text-emerald-300">
            <Cpu className="size-3" /> Runs locally · no AI service
          </span>
          <div className="ml-auto flex items-center gap-1">
            {entries.length > 0 && (
              <button
                onClick={() => setEntries([])}
                className="rounded-md p-2 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                title="Clear conversation"
              >
                <RotateCcw className="size-4" />
              </button>
            )}
            <button
              onClick={onClose}
              className="rounded-md p-2 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              aria-label="Close"
            >
              <X className="size-4" />
            </button>
          </div>
        </header>

        <div className="scroll-thin flex-1 space-y-6 overflow-y-auto p-4">
          {entries.length === 0 && (
            <div className="pt-6">
              <p className="text-lg font-semibold tracking-tight">What do you want to do?</p>
              <p className="mt-1 text-sm text-zinc-500">
                Describe a task in plain words. You'll get the closest command in each cloud, found by meaning as well as
                keywords. Name a cloud (“in azure”) to narrow it down, a control id (“AC-2”), or a full command to see its
                NIST controls (“which controls map to aws iam create-user”). Then keep going with follow-ups like “what
                about in azure?” or “which controls apply to that?”
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => ask(s)}
                    className="rounded-full border border-zinc-200 px-3 py-1.5 text-sm text-zinc-600 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700 dark:border-zinc-700 dark:text-zinc-300 dark:hover:border-sky-500/40 dark:hover:bg-sky-500/10 dark:hover:text-sky-300"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {entries.map((e) => (
            <div key={e.id} className="space-y-3">
              <div className="flex justify-end">
                <p className="max-w-[85%] rounded-2xl rounded-br-md bg-zinc-900 px-3.5 py-2 text-sm text-white dark:bg-zinc-100 dark:text-zinc-900">
                  {e.q}
                </p>
              </div>
              {!e.data && !e.error && (
                <div className="flex items-center gap-2 text-sm text-zinc-500">
                  <Loader2 className="size-4 animate-spin" /> Searching 41,000 commands…
                </div>
              )}
              {e.error && (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300">
                  {e.error}
                </p>
              )}
              {e.data && <Answer data={e.data} onNavigate={onNavigate} />}
            </div>
          ))}
          {entries.length > 0 && entries[entries.length - 1].data && !busy && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {FOLLOW_UPS.map((s) => (
                <button
                  key={s}
                  onClick={() => ask(s)}
                  className="rounded-full border border-dashed border-zinc-300 px-2.5 py-1 text-xs text-zinc-500 transition hover:border-sky-400 hover:text-sky-700 dark:border-zinc-700 dark:hover:border-sky-500/60 dark:hover:text-sky-300"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <form
          onSubmit={(ev) => {
            ev.preventDefault();
            ask(q);
          }}
          className="shrink-0 border-t border-zinc-200 p-3 dark:border-zinc-800"
        >
          <div className="flex items-end gap-2 rounded-xl border border-zinc-200 bg-white p-1.5 focus-within:border-sky-500 focus-within:ring-4 focus-within:ring-sky-500/15 dark:border-zinc-800 dark:bg-zinc-900">
            <textarea
              ref={inputRef}
              value={q}
              onChange={(ev) => setQ(ev.target.value)}
              onKeyDown={(ev) => {
                if (ev.key === "Enter" && !ev.shiftKey) {
                  ev.preventDefault();
                  ask(q);
                }
              }}
              rows={1}
              maxLength={300}
              placeholder="e.g. how do I list storage buckets in gcp"
              className="max-h-32 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none placeholder:text-zinc-400"
            />
            <button
              type="submit"
              disabled={!q.trim() || busy}
              className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-white transition hover:bg-zinc-700 disabled:opacity-30 dark:bg-white dark:text-zinc-900"
              aria-label="Ask"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}

function Answer({ data, onNavigate }: { data: AskResponse; onNavigate: () => void }) {
  const [showRelated, setShowRelated] = useState(false);
  if (data.control_commands) return <ControlCommands data={data} onNavigate={onNavigate} />;
  if (!data.best.length && !data.related.length && !data.command_controls) {
    return <p className="text-sm text-zinc-500">No close matches. Try describing the task with different words.</p>;
  }
  const cc = data.command_controls;
  return (
    <div className="space-y-4">
      {data.interpreted_as && (
        <p className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
          Understood as: <span className="font-medium">{data.interpreted_as}</span>
        </p>
      )}
      {data.summary && <p className="text-sm leading-relaxed text-zinc-800 dark:text-zinc-200"><InlineCode text={data.summary} /></p>}
      {cc && <MappedControls cc={cc} onNavigate={onNavigate} />}
      {!cc && data.providers.length > 0 && (
        <p className="text-xs text-zinc-500">
          Looking in {data.providers.map((p) => meta(p).label).join(", ")} for “{data.search_text}”
        </p>
      )}
      <div>
        <p className="mb-2 text-xs font-semibold tracking-wide text-zinc-500 uppercase">
          {cc ? "Similar commands in other clouds" : data.best.length > 1 ? "Best match in each cloud" : "Best match"}
        </p>
        <div className="card divide-y divide-zinc-100 overflow-hidden dark:divide-zinc-800/80">
          {data.best.map((h) => (
            <HitRow key={h.id} h={h} onNavigate={onNavigate} hideStrength={!!cc} />
          ))}
        </div>
      </div>

      {data.related.length > 0 && (
        <div>
          <button
            onClick={() => setShowRelated((s) => !s)}
            className="flex items-center gap-1 text-xs font-semibold tracking-wide text-zinc-500 uppercase hover:text-zinc-800 dark:hover:text-zinc-200"
          >
            Related commands · {data.related.length}
            <ChevronDown className={`size-3.5 transition-transform ${showRelated ? "rotate-180" : ""}`} />
          </button>
          {showRelated && (
            <div className="card mt-2 divide-y divide-zinc-100 overflow-hidden dark:divide-zinc-800/80">
              {data.related.map((h) => (
                <HitRow key={h.id} h={h} onNavigate={onNavigate} compact />
              ))}
            </div>
          )}
        </div>
      )}

      {data.controls.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold tracking-wide text-zinc-500 uppercase">
            {data.controls.some((c) => c.similarity != null) ? "NIST controls that match your question" : "NIST controls"}
          </p>
          <div className="flex flex-wrap gap-2">
            {data.controls.map((c) => (
              <Link
                key={c.id}
                to={`/controls/${c.id}`}
                onClick={onNavigate}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 py-1 text-xs transition hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900"
              >
                <ShieldCheck className="size-3.5 text-sky-500" />
                <span className="font-mono font-semibold">{c.id}</span>
                <span className="text-zinc-500">{c.title}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function HitRow({ h, onNavigate, compact = false, hideStrength = false }: { h: AskHit; onNavigate: () => void; compact?: boolean; hideStrength?: boolean }) {
  const s = STRENGTH[h.strength];
  return (
    <div className="group flex items-start gap-3 px-3 py-2.5 transition hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
      <ProviderMark id={h.provider} size="sm" />
      <Link to={commandHref(h.provider, h.path)} onClick={onNavigate} className="min-w-0 flex-1">
        <p className="font-mono text-[12.5px] font-medium break-words group-hover:text-sky-600 dark:group-hover:text-sky-400">
          {h.full_command}
        </p>
        {!compact && h.description && <p className="mt-0.5 line-clamp-2 text-xs text-zinc-500">{h.description}</p>}
      </Link>
      {!hideStrength && (
        <span className="mt-1 flex shrink-0 items-center gap-1.5 text-[11px] text-zinc-500" title={`Similarity ${h.similarity.toFixed(2)}`}>
          <span className={`size-2 rounded-full ${s.cls}`} />
          <span className="hidden sm:inline">{s.label}</span>
        </span>
      )}
      <CopyButton text={h.full_command} className="-my-1 shrink-0 opacity-0 transition group-hover:opacity-100 focus:opacity-100" />
    </div>
  );
}

function ControlCommands({ data, onNavigate }: { data: AskResponse; onNavigate: () => void }) {
  const c = data.control_commands!;
  return (
    <div className="space-y-3">
      {data.summary && <p className="text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">{data.summary}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Link
          to={`/controls/${c.id}`}
          onClick={onNavigate}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 py-1 text-xs hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900"
        >
          <ShieldCheck className="size-3.5 text-sky-500" />
          <span className="font-mono font-semibold">{c.id}</span>
          <span className="text-zinc-500">{c.title}</span>
        </Link>
        {Object.entries(c.provider_counts).map(([p, n]) => (
          <span key={p} className="text-[11px] text-zinc-500">
            {meta(p).label} {n.toLocaleString()}
          </span>
        ))}
      </div>
      {c.commands.length > 0 && (
        <div className="card divide-y divide-zinc-100 overflow-hidden dark:divide-zinc-800/80">
          {c.commands.map((h) => (
            <div key={h.id} className="group flex items-start gap-3 px-3 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
              <ProviderMark id={h.provider} size="sm" />
              <Link to={commandHref(h.provider, h.path)} onClick={onNavigate} className="min-w-0 flex-1">
                <p className="font-mono text-[12.5px] font-medium break-words group-hover:text-sky-600 dark:group-hover:text-sky-400">
                  {h.full_command}
                </p>
                {h.description && <p className="mt-0.5 line-clamp-2 text-xs text-zinc-500">{h.description}</p>}
              </Link>
              <CopyButton text={h.full_command} className="-my-1 shrink-0 opacity-0 transition group-hover:opacity-100 focus:opacity-100" />
            </div>
          ))}
        </div>
      )}
      <Link to={`/controls/${c.id}`} onClick={onNavigate} className="inline-block text-xs font-medium text-sky-600 hover:underline dark:text-sky-400">
        See all {c.id} commands and the control statement →
      </Link>
    </div>
  );
}

function MappedControls({ cc, onNavigate }: { cc: NonNullable<AskResponse["command_controls"]>; onNavigate: () => void }) {
  const href = commandHref(cc.command.provider, cc.command.path);
  return (
    <div>
      <p className="mb-2 flex flex-wrap items-center gap-1.5 text-xs font-semibold tracking-wide text-zinc-500 uppercase">
        NIST 800-53 controls mapped to
        <Link to={href} onClick={onNavigate} className="font-mono normal-case tracking-normal text-sky-600 hover:underline dark:text-sky-400">
          {cc.command.full_command}
        </Link>
      </p>
      {cc.command.is_group ? (
        <p className="text-sm text-zinc-500">That's a command group; controls are mapped to individual commands inside it.</p>
      ) : cc.controls.length === 0 ? (
        <p className="text-sm text-zinc-500">
          No mapping rule covers this command, so no control is claimed. That's expected for commands that don't configure
          security, such as plain copies or listings.
        </p>
      ) : (
        <div className="card divide-y divide-zinc-100 overflow-hidden dark:divide-zinc-800/80">
          {cc.controls.map((c) => (
            <div key={c.id} className="group flex items-center gap-3 px-3 py-2 transition hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
              <span className="w-5 shrink-0 text-right text-[11px] text-zinc-400 tabular-nums">#{c.rank}</span>
              <Link
                to={`/controls/${c.id}`}
                onClick={onNavigate}
                className="shrink-0 rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white hover:bg-sky-600 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-sky-400"
              >
                {c.id}
              </Link>
              <Link to={`/controls/${c.id}`} onClick={onNavigate} className="min-w-0 flex-1">
                <p className="truncate text-sm group-hover:text-sky-600 dark:group-hover:text-sky-400">{c.title}</p>
                <p className="line-clamp-2 text-[11px] text-zinc-500">{c.reason || c.family}</p>
              </Link>
              {c.method === "reviewed" ? <Badge tone="emerald">reviewed</Badge> : <Badge tone="amber">unreviewed</Badge>}
              {c.withdrawn && <Badge tone="amber">withdrawn</Badge>}
              <a
                href={c.nist_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-1 text-[11px] text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                title="Official NIST text"
              >
                NIST <ExternalLink className="size-3" />
              </a>
            </div>
          ))}
        </div>
      )}
      {!cc.command.is_group && cc.controls.length > 0 && (
        <p className="mt-2 text-[11px] leading-relaxed text-zinc-500">
          Mapped by explicit rules with the reason shown. “Unreviewed” means no compliance professional has checked it, so
          it isn't compliance evidence on its own.
        </p>
      )}
      {!cc.command.is_group && cc.controls.length > 0 && (
        <Link
          to={`${href}?tab=nist`}
          onClick={onNavigate}
          className="mt-2 inline-block text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
        >
          See control statements and AI rationale on the command page →
        </Link>
      )}
    </div>
  );
}

/** Render `backticked` spans in a summary sentence as code. */
function InlineCode({ text }: { text: string }) {
  return (
    <>
      {text.split(/(`[^`]+`)/).map((part, i) =>
        part.startsWith("`") && part.endsWith("`") ? (
          <code key={i} className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-[12px] dark:bg-zinc-800">
            {part.slice(1, -1)}
          </code>
        ) : (
          part
        ),
      )}
    </>
  );
}
