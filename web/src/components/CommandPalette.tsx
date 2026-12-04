import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowRight, CornerDownLeft, FolderTree, Loader2, Search, Terminal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { api, commandHref } from "../lib/api";
import { useDebounced } from "../lib/hooks";
import { PROVIDER_META } from "../lib/providers";
import { Highlight, ProviderMark } from "./ui";

const SUGGESTIONS = ["list buckets", "create cluster", "rotate key", "assign role", "delete snapshot", "describe instances"];

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [provider, setProvider] = useState<string | undefined>();
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dq = useDebounced(q.trim(), 120);

  const { data, isFetching } = useQuery({
    queryKey: ["palette", dq, provider],
    queryFn: ({ signal }) => api.search(dq, { provider, limit: 10 }, signal),
    enabled: open && dq.length > 0,
    placeholderData: keepPreviousData,
  });
  const hits = dq ? (data?.hits ?? []) : [];

  useEffect(() => {
    if (open) {
      setActive(0);
      requestAnimationFrame(() => inputRef.current?.select());
    }
  }, [open]);

  useEffect(() => setActive(0), [dq, provider]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open) return null;

  const go = (href: string) => {
    onClose();
    navigate(href);
  };
  const seeAll = () => go(`/search?q=${encodeURIComponent(q.trim())}${provider ? `&provider=${provider}` : ""}`);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const max = hits.length; // last index = "see all"
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, max));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && q.trim()) {
      e.preventDefault();
      const h = hits[active];
      if (h) go(commandHref(h.provider, h.path));
      else seeAll();
    } else if (e.key === "Escape") {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]" onKeyDown={onKeyDown}>
      <div className="absolute inset-0 bg-zinc-950/40 backdrop-blur-[2px] dark:bg-black/60" onClick={onClose} />
      <div className="relative w-full max-w-2xl overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl shadow-zinc-950/20 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center gap-3 border-b border-zinc-200 px-4 dark:border-zinc-800">
          {isFetching ? <Loader2 className="size-5 animate-spin text-sky-500" /> : <Search className="size-5 text-zinc-400" />}
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search 37,000 commands across every cloud…"
            className="h-14 flex-1 bg-transparent text-base outline-none placeholder:text-zinc-400"
            spellCheck={false}
            autoComplete="off"
          />
          <kbd className="kbd">esc</kbd>
        </div>

        <div className="scroll-thin flex gap-1.5 overflow-x-auto border-b border-zinc-200 px-4 py-2 dark:border-zinc-800">
          <FilterPill active={!provider} onClick={() => setProvider(undefined)}>
            All clouds
          </FilterPill>
          {Object.entries(PROVIDER_META).map(([id, m]) => (
            <FilterPill key={id} active={provider === id} onClick={() => setProvider(provider === id ? undefined : id)}>
              <span className="size-1.5 rounded-full" style={{ backgroundColor: m.color }} />
              {m.label}
              {dq && data?.facets[id] != null && <span className="text-zinc-400 tabular-nums">{data.facets[id]}</span>}
            </FilterPill>
          ))}
        </div>

        <div ref={listRef} className="scroll-thin max-h-[52vh] overflow-y-auto p-2">
          {!dq && (
            <div className="px-2 py-3">
              <p className="mb-2 text-xs font-medium tracking-wide text-zinc-400 uppercase">Try</p>
              <div className="flex flex-wrap gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => setQ(s)}
                    className="rounded-full border border-zinc-200 px-3 py-1 text-sm text-zinc-600 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700 dark:border-zinc-700 dark:text-zinc-300 dark:hover:border-sky-500/40 dark:hover:bg-sky-500/10 dark:hover:text-sky-300"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {dq && data && hits.length === 0 && !isFetching && (
            <p className="px-3 py-10 text-center text-sm text-zinc-500">No commands match “{dq}”.</p>
          )}

          {hits.map((h, i) => (
            <button
              key={h.id}
              data-idx={i}
              onMouseMove={() => setActive(i)}
              onClick={() => go(commandHref(h.provider, h.path))}
              className={`flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left ${
                active === i ? "bg-zinc-100 dark:bg-zinc-800" : ""
              }`}
            >
              <ProviderMark id={h.provider} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 font-mono text-[13px]">
                  <span className="truncate">
                    <Highlight text={h.full_command} query={dq} />
                  </span>
                  {h.is_group && <FolderTree className="size-3.5 shrink-0 text-zinc-400" />}
                </div>
                {h.description && (
                  <p className="mt-0.5 truncate text-xs text-zinc-500">
                    <Highlight text={h.description} query={dq} />
                  </p>
                )}
              </div>
              {active === i && <CornerDownLeft className="mt-1 size-4 shrink-0 text-zinc-400" />}
            </button>
          ))}

          {dq && data && data.total > 0 && (
            <button
              data-idx={hits.length}
              onMouseMove={() => setActive(hits.length)}
              onClick={seeAll}
              className={`mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-sky-600 dark:text-sky-400 ${
                active === hits.length ? "bg-zinc-100 dark:bg-zinc-800" : ""
              }`}
            >
              <Terminal className="size-4" />
              See all {data.total.toLocaleString()} results
              <ArrowRight className="ml-auto size-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-4 border-t border-zinc-200 bg-zinc-50/80 px-4 py-2 text-[11px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
          <span className="flex items-center gap-1">
            <kbd className="kbd">↑</kbd>
            <kbd className="kbd">↓</kbd> navigate
          </span>
          <span className="flex items-center gap-1">
            <kbd className="kbd">↵</kbd> open
          </span>
          <span className="ml-auto">Searches command paths, descriptions & flags</span>
        </div>
      </div>
    </div>
  );
}

function FilterPill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition ${
        active
          ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
          : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
      }`}
    >
      {children}
    </button>
  );
}
