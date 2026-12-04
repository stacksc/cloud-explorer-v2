import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { FolderTree, Loader2, Search, SearchX } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { Badge, EmptyState, Highlight, ProviderMark, Skeleton } from "../components/ui";
import { api, commandHref } from "../lib/api";
import { fmt, useDebounced } from "../lib/hooks";
import { meta, PROVIDER_META } from "../lib/providers";

const PAGE = 30;

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const urlQ = params.get("q") ?? "";
  const provider = params.get("provider") ?? undefined;
  const [q, setQ] = useState(urlQ);
  const dq = useDebounced(q.trim(), 200);

  useEffect(() => setQ(urlQ), [urlQ]);
  useEffect(() => {
    if (dq !== urlQ) {
      const next = new URLSearchParams(params);
      if (dq) next.set("q", dq);
      else next.delete("q");
      setParams(next, { replace: true });
    }
  }, [dq]);

  const setProvider = (p?: string) => {
    const next = new URLSearchParams(params);
    if (p) next.set("provider", p);
    else next.delete("provider");
    setParams(next, { replace: true });
  };

  const query = useInfiniteQuery({
    queryKey: ["search", urlQ, provider],
    queryFn: ({ pageParam, signal }) => api.search(urlQ, { provider, limit: PAGE, offset: pageParam }, signal),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.length * PAGE;
      return loaded < last.total ? loaded : undefined;
    },
    enabled: urlQ.length > 0,
    placeholderData: keepPreviousData,
  });

  const first = query.data?.pages[0];
  const hits = query.data?.pages.flatMap((p) => p.hits) ?? [];
  const allCount = first ? Object.values(first.facets).reduce((a, b) => a + b, 0) : 0;

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-zinc-400" />
        {query.isFetching && (
          <Loader2 className="absolute top-1/2 right-4 size-4 -translate-y-1/2 animate-spin text-sky-500" />
        )}
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
          placeholder="Search commands, descriptions and flags…"
          className="input h-12 rounded-xl pl-12 text-base"
          spellCheck={false}
        />
      </div>

      {urlQ && (
        <div className="scroll-thin mt-4 flex gap-2 overflow-x-auto pb-1">
          <FacetButton active={!provider} onClick={() => setProvider(undefined)} label="All clouds" count={allCount} />
          {Object.keys(PROVIDER_META)
            .filter((id) => first?.facets[id] || provider === id)
            .sort((a, b) => (first?.facets[b] ?? 0) - (first?.facets[a] ?? 0))
            .map((id) => (
              <FacetButton
                key={id}
                active={provider === id}
                onClick={() => setProvider(provider === id ? undefined : id)}
                label={meta(id).label}
                color={meta(id).color}
                count={first?.facets[id] ?? 0}
              />
            ))}
        </div>
      )}

      <div className="mt-6">
        {!urlQ && (
          <EmptyState icon={<Search className="size-8" />} title="Search every cloud CLI">
            Try “list buckets”, “create cluster” or a flag like “--kms-key”.
          </EmptyState>
        )}

        {urlQ && query.isLoading && (
          <div className="space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-[72px] rounded-xl" />
            ))}
          </div>
        )}

        {first && (
          <p className="mb-3 text-sm text-zinc-500">
            {fmt(first.total)} {first.total === 1 ? "command" : "commands"} for{" "}
            <span className="font-medium text-zinc-900 dark:text-zinc-100">“{urlQ}”</span>
            {provider && <> in {meta(provider).label}</>}
          </p>
        )}

        {first && first.total === 0 && (
          <EmptyState icon={<SearchX className="size-8" />} title="No matching commands">
            Try fewer words or a different term. Search matches command names, descriptions and option flags.
          </EmptyState>
        )}

        <ul className="space-y-2">
          {hits.map((h) => (
            <li key={h.id}>
              <Link to={commandHref(h.provider, h.path)} className="card card-hover flex items-start gap-4 p-4">
                <ProviderMark id={h.provider} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="font-mono text-[14px] font-medium break-all">
                      <Highlight text={h.full_command} query={urlQ} />
                    </code>
                    {h.is_group && (
                      <Badge>
                        <FolderTree className="mr-1 size-3" />
                        {h.child_count} subcommands
                      </Badge>
                    )}
                  </div>
                  {h.description ? (
                    <p className="mt-1 line-clamp-2 text-sm text-zinc-600 dark:text-zinc-400">
                      <Highlight text={h.description} query={urlQ} />
                    </p>
                  ) : (
                    <p className="mt-1 text-sm text-zinc-400 italic">No description</p>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>

        {query.hasNextPage && (
          <div className="mt-6 flex justify-center">
            <button
              onClick={() => query.fetchNextPage()}
              disabled={query.isFetchingNextPage}
              className="flex items-center gap-2 rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium transition hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-800 dark:hover:bg-zinc-900"
            >
              {query.isFetchingNextPage && <Loader2 className="size-4 animate-spin" />}
              Load more · {fmt(first!.total - hits.length)} remaining
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function FacetButton({
  active,
  onClick,
  label,
  count,
  color,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count: number;
  color?: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex shrink-0 items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
        active
          ? "border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900"
          : "border-zinc-200 text-zinc-600 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900"
      }`}
    >
      {color && <span className="size-2 rounded-full" style={{ backgroundColor: color }} />}
      {label}
      <span className={`text-xs tabular-nums ${active ? "opacity-70" : "text-zinc-400"}`}>{fmt(count)}</span>
    </button>
  );
}
