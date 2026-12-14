import { Select } from "../components/Select";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, ExternalLink, Filter, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";

import { Badge, CopyButton, EmptyState, Highlight, ProviderMark, Skeleton } from "../components/ui";
import { api, ApiError, commandHref } from "../lib/api";
import { fmt } from "../lib/hooks";
import { meta, PROVIDER_META } from "../lib/providers";
import { NotFound } from "./NotFound";

const NIST_HOME = "https://csrc.nist.gov/publications/detail/sp/800-53/rev-5/final";

/* ─────────────────────────── /controls ─────────────────────────── */

export function ControlsPage() {
  const { data, isLoading } = useQuery({ queryKey: ["controls"], queryFn: api.controls });
  const [filter, setFilter] = useState("");
  const [params, setParams] = useSearchParams();
  const family = params.get("family");

  const families = useMemo(() => {
    const m = new Map<string, number>();
    data?.forEach((c) => m.set(c.family, (m.get(c.family) ?? 0) + 1));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [data]);

  const groups = useMemo(() => {
    const f = filter.trim().toLowerCase();
    const shown = (data ?? []).filter(
      (c) =>
        (!family || c.family === family) &&
        (!f || c.id.toLowerCase().includes(f) || c.title.toLowerCase().includes(f) || c.description.toLowerCase().includes(f)),
    );
    const g = new Map<string, typeof shown>();
    shown.forEach((c) => g.set(c.family, [...(g.get(c.family) ?? []), c]));
    return [...g.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [data, filter, family]);

  const setFamily = (f: string | null) => {
    const next = new URLSearchParams(params);
    if (f) next.set("family", f);
    else next.delete("family");
    setParams(next, { replace: true });
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium text-sky-600 dark:text-sky-400">
            <ShieldCheck className="size-4" /> NIST SP 800-53 Rev. 5
          </div>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Security controls</h1>
          <p className="mt-2 max-w-2xl text-zinc-600 dark:text-zinc-400">
            {data ? `${data.length} controls in ${families.length} families` : "Loading…"}, each linked to the cloud CLI
            commands that relate to it.
          </p>
        </div>
        <a
          href={NIST_HOME}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-2 text-sm font-medium transition hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900"
        >
          SP 800-53 on nist.gov <ExternalLink className="size-3.5" />
        </a>
      </div>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full max-w-sm">
          <Filter className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by id, title or text…" className="input pl-9" />
        </div>
        <Select
          value={family ?? ""}
          onChange={(v) => setFamily(v || null)}
          label="Control family"
          className="w-full max-w-xs"
          options={[{ value: "", label: "All families" }, ...families.map(([f, n]) => ({ value: f, label: `${f} (${n})` }))]}
        />
      </div>

      {isLoading && (
        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 9 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      )}

      {data && groups.length === 0 && (
        <div className="mt-8">
          <EmptyState icon={<Filter className="size-7" />} title="No controls match" />
        </div>
      )}

      {groups.map(([fam, items]) => (
        <section key={fam} className="mt-10">
          <h2 className="mb-3 flex items-baseline gap-2 text-sm font-semibold">
            {fam} <span className="font-normal text-zinc-400">· {items.length}</span>
          </h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((c) => (
              <Link key={c.id} to={`/controls/${c.id}`} className="card card-hover flex flex-col p-4">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
                    {c.id}
                  </span>
                  <span className="truncate text-sm font-medium">
                    <Highlight text={c.title} query={filter} />
                  </span>
                </div>
                {c.withdrawn ? (
                  <p className="mt-2">
                    <Badge tone="amber">withdrawn in Rev. 5</Badge>
                  </p>
                ) : (
                  <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-zinc-500">{c.description}</p>
                )}
                <p className="mt-auto pt-3 text-xs text-zinc-400 tabular-nums">
                  {c.command_count ? `${fmt(c.command_count)} mapped ${c.command_count === 1 ? "command" : "commands"}` : "No mapped commands"}
                </p>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/* ─────────────────────────── /controls/:id ─────────────────────────── */

export function ControlPage() {
  const { id = "" } = useParams();
  const [provider, setProvider] = useState<string | undefined>();
  const { data, error, isLoading } = useQuery({
    queryKey: ["control", id, provider],
    queryFn: () => api.control(id, provider),
    placeholderData: (prev) => (prev?.id === id.toUpperCase() ? prev : undefined),
  });
  const { data: all } = useQuery({ queryKey: ["controls"], queryFn: api.controls });

  if (error) {
    return <NotFound message={error instanceof ApiError && error.status === 404 ? `No control “${id}”.` : String(error)} />;
  }
  if (isLoading || !data) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="mt-4 h-10 w-2/3" />
        <Skeleton className="mt-6 h-28 w-full rounded-xl" />
        <Skeleton className="mt-6 h-48 w-full rounded-xl" />
      </div>
    );
  }

  const siblings = all?.filter((c) => c.family === data.family && c.id !== data.id) ?? [];
  const maxCount = Math.max(...Object.values(data.provider_counts), 1);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8 sm:py-10">
      <nav className="mb-5 flex flex-wrap items-center gap-1 text-sm text-zinc-500">
        <Link to="/controls" className="hover:text-zinc-900 dark:hover:text-zinc-100">Controls</Link>
        <ChevronRight className="size-3.5 text-zinc-300 dark:text-zinc-700" />
        <Link to={`/controls?family=${encodeURIComponent(data.family)}`} className="hover:text-zinc-900 dark:hover:text-zinc-100">
          {data.family}
        </Link>
        <ChevronRight className="size-3.5 text-zinc-300 dark:text-zinc-700" />
        <span className="font-mono text-zinc-900 dark:text-zinc-100">{data.id}</span>
      </nav>

      <header className="card flex flex-wrap items-start gap-4 p-5">
        <span className="rounded-xl bg-zinc-900 px-3 py-2 font-mono text-lg font-bold text-white dark:bg-zinc-100 dark:text-zinc-900">
          {data.id}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{data.title}</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {data.family} · NIST SP 800-53 Rev. 5 ·{" "}
            {data.command_count ? `${fmt(data.command_count)} mapped ${data.command_count === 1 ? "command" : "commands"}` : "no mapped commands"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <CopyButton text={data.id} label="Copy ID" />
          <a
            href={data.nist_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white transition hover:bg-zinc-700 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            Official NIST text <ExternalLink className="size-3.5" />
          </a>
        </div>
      </header>

      <section className="card mt-8 p-5">
        <h2 className="mb-2 text-xs font-semibold tracking-wider text-zinc-500 uppercase">Control statement</h2>
        {data.withdrawn ? (
          <p className="text-amber-800 dark:text-amber-200">
            NIST withdrew this control in SP 800-53 Rev. 5.
            {data.incorporated_into && (
              <>
                {" "}It was incorporated into{" "}
                {data.incorporated_into.split(", ").map((id, i) => (
                  <span key={id}>
                    {i > 0 && ", "}
                    <Link to={`/controls/${id}`} className="font-mono font-semibold underline underline-offset-2">{id}</Link>
                  </span>
                ))}
                .
              </>
            )}
          </p>
        ) : (
          <>
            <Statement text={data.description} />
            <p className="mt-3 text-xs text-zinc-400">Source: NIST SP 800-53 Rev. 5.2.0, official OSCAL catalog.</p>
          </>
        )}
      </section>

      {data.guidance && !data.withdrawn && (
        <section className="card mt-6 p-5">
          <details open className="group">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs font-semibold tracking-wider text-zinc-500 uppercase select-none [&::-webkit-details-marker]:hidden">
              <ChevronDown className="size-4 -rotate-90 transition group-open:rotate-0" />
              Discussion (NIST guidance)
            </summary>
            <div className="mt-3 max-w-prose space-y-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {data.guidance.split(/\n+/).map((para, i) => (
                <p key={i}>
                  <Guidance text={para} />
                </p>
              ))}
            </div>
          </details>
        </section>
      )}

      {data.command_count > 0 && (
      <section className="mt-8">
        <h2 className="mb-3 text-xs font-semibold tracking-wider text-zinc-500 uppercase">Coverage by cloud</h2>
        <div className="card space-y-2.5 p-5">
          {Object.entries(data.provider_counts).map(([p, n]) => (
            <button
              key={p}
              onClick={() => setProvider(provider === p ? undefined : p)}
              className={`group grid w-full grid-cols-[7rem_1fr_3rem] items-center gap-3 rounded-md text-left text-sm transition ${
                provider && provider !== p ? "opacity-40 hover:opacity-80" : ""
              }`}
              title={`Show ${meta(p).label} commands only`}
            >
              <span className="flex items-center gap-2 truncate">
                <ProviderMark id={p} size="sm" />
                <span className="truncate text-zinc-600 dark:text-zinc-400">{meta(p).label}</span>
              </span>
              <span className="h-2.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                <span
                  className="block h-full rounded-full transition-all group-hover:brightness-110"
                  style={{ width: `${(n / maxCount) * 100}%`, backgroundColor: meta(p).color }}
                />
              </span>
              <span className="text-right text-xs text-zinc-500 tabular-nums">{fmt(n)}</span>
            </button>
          ))}
        </div>
      </section>
      )}

      <section className="mt-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-semibold tracking-wider text-zinc-500 uppercase">
            Mapped commands{provider && <> in {meta(provider).label}</>}
            <span className="ml-2 font-normal tracking-normal text-zinc-400 normal-case">
              {data.reviewed_count ? `${fmt(data.reviewed_count)} reviewed · ` : ""}rule-based, mostly unreviewed
            </span>
          </h2>
          <div className="flex flex-wrap gap-1">
            <Pill active={!provider} onClick={() => setProvider(undefined)}>All</Pill>
            {Object.keys(PROVIDER_META)
              .filter((p) => data.provider_counts[p])
              .map((p) => (
                <Pill key={p} active={provider === p} onClick={() => setProvider(p)}>
                  <span className="size-1.5 rounded-full" style={{ backgroundColor: meta(p).color }} />
                  {meta(p).label}
                </Pill>
              ))}
          </div>
        </div>
        <div className="card divide-y divide-zinc-100 overflow-hidden dark:divide-zinc-800/80">
          {data.commands.map((c) => (
            <Link
              key={c.id}
              to={commandHref(c.provider, c.path)}
              className="group flex items-center gap-3 px-4 py-3 transition hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
            >
              <ProviderMark id={c.provider} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-mono text-[13px] font-medium group-hover:text-sky-600 dark:group-hover:text-sky-400">
                  {c.full_command}
                </p>
                {c.description && <p className="truncate text-xs text-zinc-500">{c.description}</p>}
              </div>
              <ChevronRight className="size-4 shrink-0 text-zinc-300 dark:text-zinc-700" />
            </Link>
          ))}
          {data.commands.length === 0 && (
            <p className="px-4 py-8 text-center text-sm text-zinc-500">
              {data.withdrawn ? "Withdrawn controls aren't mapped to commands." : "No mapping rule points commands at this control yet."}
            </p>
          )}
        </div>
      </section>

      {siblings.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-xs font-semibold tracking-wider text-zinc-500 uppercase">Other {data.family} controls</h2>
          <div className="flex flex-wrap gap-2">
            {siblings.map((c) => (
              <Link
                key={c.id}
                to={`/controls/${c.id}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 py-1 text-xs transition hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900"
              >
                <span className="font-mono font-semibold">{c.id}</span>
                <span className="text-zinc-500">{c.title}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/** NIST guidance text mentions other controls as "[MP-5](#mp-5)"; show them as links to those controls. */
function Guidance({ text }: { text: string }) {
  const parts = text.split(/(\[[A-Za-z]{2}-\d+(?:\(\d+\))?\]\(#[^)]*\))/);
  return (
    <>
      {parts.map((part, i) => {
        const m = part.match(/^\[([A-Za-z]{2}-\d+)(\(\d+\))?\]\(#[^)]*\)$/);
        if (!m) return part;
        return (
          <Link key={i} to={`/controls/${m[1].toUpperCase()}`} className="font-mono font-medium text-sky-600 hover:underline dark:text-sky-400">
            {m[1].toUpperCase()}
            {m[2] ?? ""}
          </Link>
        );
      })}
    </>
  );
}

/** Renders OSCAL statement text with its a./1./(a) structure indented and [Assignment: …] parameters set off as chips. */
function Statement({ text }: { text: string }) {
  const levelOf = (line: string): { level: number; marker: string; rest: string } => {
    const rules: [RegExp, number][] = [
      [/^([a-z]{1,2}\.)\s+/, 0],
      [/^(\d+\.)\s+/, 1],
      [/^(\([a-z]{1,2}\))\s+/, 2],
      [/^(\(\d+\))\s+/, 3],
    ];
    for (const [re, level] of rules) {
      const m = line.match(re);
      if (m) return { level, marker: m[1], rest: line.slice(m[0].length) };
    }
    return { level: 0, marker: "", rest: line };
  };
  const chips = (t: string) =>
    t.split(/(\[(?:Assignment|Selection)[^\]]*\])/).map((part, i) =>
      i % 2 ? (
        <span
          key={i}
          className="rounded bg-sky-500/10 px-1 py-px text-[0.92em] text-sky-800 dark:bg-sky-400/10 dark:text-sky-300"
        >
          {part}
        </span>
      ) : (
        part
      ),
    );
  return (
    <div className="max-w-prose space-y-2 leading-relaxed text-zinc-700 dark:text-zinc-300">
      {text
        .split("\n")
        .filter((l) => l.trim())
        .map((line, i) => {
          const { level, marker, rest } = levelOf(line.trim());
          return (
            <div key={i} className="flex gap-2" style={{ paddingLeft: `${level * 1.25}rem` }}>
              {marker && <span className="w-7 shrink-0 font-mono text-sm text-zinc-400">{marker}</span>}
              <p>{chips(rest)}</p>
            </div>
          );
        })}
    </div>
  );
}

function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition ${
        active ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
      }`}
    >
      {children}
    </button>
  );
}
