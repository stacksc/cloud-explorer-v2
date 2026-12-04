import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Filter, Loader2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { api, commandHref, type CommandSummary } from "../lib/api";
import { ProviderSelect } from "./ProviderSelect";

function useActivePath() {
  const params = useParams();
  return (params["*"] ?? "").split("/").filter(Boolean).map(decodeURIComponent).join(" ");
}

export function Sidebar({ provider }: { provider: string }) {
  const activePath = useActivePath();
  const [filter, setFilter] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["tree", provider, ""],
    queryFn: () => api.tree(provider, ""),
  });

  const services = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return f ? data?.filter((s) => s.name.toLowerCase().includes(f)) : data;
  }, [data, filter]);

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b border-zinc-200/80 p-3 dark:border-zinc-800/80">
        <ProviderSelect value={provider} />
        <div className="relative">
          <Filter className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-zinc-400" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={data ? `Filter ${data.length} entries` : "Filter…"}
            className="input py-1.5 pl-8 text-[13px]"
          />
        </div>
      </div>
      <nav className="scroll-thin flex-1 overflow-y-auto p-2 text-[13px]">
        {isLoading &&
          Array.from({ length: 14 }).map((_, i) => (
            <div key={i} className="mx-2 my-2 h-3.5 animate-pulse rounded bg-zinc-200/70 dark:bg-zinc-800/70" style={{ width: `${45 + ((i * 37) % 45)}%` }} />
          ))}
        {services?.map((s) => (
          <TreeNode key={s.id} node={s} activePath={activePath} depth={0} />
        ))}
        {services && services.length === 0 && <p className="px-3 py-6 text-center text-zinc-500">No services match “{filter}”</p>}
      </nav>
    </div>
  );
}

function TreeNode({ node, activePath, depth }: { node: CommandSummary; activePath: string; depth: number }) {
  const isActive = activePath === node.path;
  const isAncestor = activePath.startsWith(node.path + " ");
  const [open, setOpen] = useState(isAncestor || isActive);
  const ref = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (isAncestor) setOpen(true);
  }, [isAncestor]);

  useEffect(() => {
    if (isActive) ref.current?.scrollIntoView({ block: "nearest" });
  }, [isActive]);

  const { data, isFetching } = useQuery({
    queryKey: ["tree", node.provider, node.path],
    queryFn: () => api.tree(node.provider, node.path),
    enabled: open && node.is_group,
  });

  return (
    <div>
      <div
        className={`group flex items-center rounded-md ${
          isActive
            ? "bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300"
            : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/70 dark:hover:text-zinc-100"
        }`}
        style={{ paddingLeft: depth * 12 }}
      >
        {node.is_group ? (
          <button
            onClick={() => setOpen((o) => !o)}
            className="flex size-6 shrink-0 items-center justify-center rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            aria-label={open ? "Collapse" : "Expand"}
          >
            {isFetching && !data ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              <ChevronRight className={`size-3.5 transition-transform ${open ? "rotate-90" : ""}`} />
            )}
          </button>
        ) : (
          <span className="size-6 shrink-0" />
        )}
        <Link
          ref={ref}
          to={commandHref(node.provider, node.path)}
          onClick={() => node.is_group && setOpen(true)}
          className={`flex min-w-0 flex-1 items-center gap-2 py-1 pr-2 font-mono text-[12.5px] ${isActive ? "font-semibold" : ""}`}
        >
          <span className="truncate">{node.name}</span>
          {node.is_group && (
            <span className="ml-auto shrink-0 text-[10.5px] text-zinc-400 tabular-nums opacity-0 transition group-hover:opacity-100">
              {node.child_count}
            </span>
          )}
        </Link>
      </div>
      {open && data && (
        <div className="relative">
          <span className="absolute top-0 bottom-1 w-px bg-zinc-200 dark:bg-zinc-800" style={{ left: depth * 12 + 11.5 }} />
          {data.map((c) => (
            <TreeNode key={c.id} node={c} activePath={activePath} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}
