import { useQuery } from "@tanstack/react-query";
import {
  Check, ChevronDown, ChevronRight, ExternalLink, Filter, Info, ShieldCheck, Sparkles, SquareTerminal, Terminal, X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";

import { Badge, CopyButton, EmptyState, Highlight, ProviderChip, ProviderMark, Skeleton } from "../components/ui";
import { api, ApiError, commandHref, type CommandDetail, type ControlMapping, type Option } from "../lib/api";
import { fmt } from "../lib/hooks";
import { commandIcon } from "../lib/icons";
import { meta, PROVIDER_META } from "../lib/providers";
import { NotFound } from "./NotFound";

export function CommandPage() {
  const params = useParams();
  const provider = params.provider!;
  const path = (params["*"] ?? "").split("/").filter(Boolean).map(decodeURIComponent).join(" ");

  const { data, error, isLoading } = useQuery({
    queryKey: ["command", provider, path],
    queryFn: () => api.command(provider, path),
    enabled: provider in PROVIDER_META,
  });

  if (!(provider in PROVIDER_META)) return <NotFound />;
  if (error) {
    return (
      <NotFound
        message={error instanceof ApiError && error.status === 404 ? `No command “${provider} ${path}”.` : String(error)}
      />
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8 sm:py-10">
      <Breadcrumbs provider={provider} crumbs={data?.breadcrumbs} loadingPath={path} />
      {isLoading || !data ? <PageSkeleton /> : data.is_group ? <GroupView cmd={data} /> : <LeafView key={data.id} cmd={data} />}
    </div>
  );
}

function Breadcrumbs({
  provider,
  crumbs,
  loadingPath,
}: {
  provider: string;
  crumbs?: CommandDetail["breadcrumbs"];
  loadingPath: string;
}) {
  const items = crumbs ?? loadingPath.split(" ").filter(Boolean).map((n, i, a) => ({ name: n, path: a.slice(0, i + 1).join(" ") }));
  return (
    <nav className="mb-5 flex flex-wrap items-center gap-1 text-sm text-zinc-500">
      <Link to={`/${provider}`} className="flex items-center gap-1.5 rounded px-1 py-0.5 hover:text-zinc-900 dark:hover:text-zinc-100">
        <ProviderMark id={provider} size="sm" />
        {meta(provider).label}
      </Link>
      {items.map((c, i) => (
        <span key={c.path} className="flex items-center gap-1">
          <ChevronRight className="size-3.5 text-zinc-300 dark:text-zinc-700" />
          {i === items.length - 1 ? (
            <span className="font-mono text-[13px] text-zinc-900 dark:text-zinc-100">{c.name}</span>
          ) : (
            <Link to={commandHref(provider, c.path)} className="rounded px-1 py-0.5 font-mono text-[13px] hover:text-zinc-900 dark:hover:text-zinc-100">
              {c.name}
            </Link>
          )}
        </span>
      ))}
    </nav>
  );
}

function RootHeader({ cmd, kind }: { cmd: CommandDetail; kind: string }) {
  const { data: providers } = useQuery({ queryKey: ["providers"], queryFn: api.providers });
  const p = providers?.find((x) => x.id === cmd.provider);
  const m = meta(cmd.provider);
  return (
    <header className="flex items-start gap-4">
      <ProviderMark id={cmd.provider} size="lg" />
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{p?.name ?? m.label}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-zinc-500">
          <code className="inline-flex items-center gap-1 rounded-md bg-zinc-100 py-0.5 pr-0.5 pl-2 font-mono text-[13px] text-zinc-800 dark:bg-zinc-800/80 dark:text-zinc-200">
            {cmd.full_command}
            <CopyButton text={cmd.full_command} className="px-1.5 py-0.5" />
          </code>
          <span>{kind}</span>
          {p && (
            <>
              <span className="text-zinc-300 dark:text-zinc-700">·</span>
              <span>{fmt(p.command_count)} commands in total</span>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

function Header({ cmd, kind }: { cmd: CommandDetail; kind: string }) {
  if (!cmd.path) return <RootHeader cmd={cmd} kind={kind} />;
  return (
    <header>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <ProviderChip id={cmd.provider} />
        <span className="text-zinc-300 dark:text-zinc-700">·</span>
        <span className="font-medium text-zinc-500">{kind}</span>
      </div>
      <div className="mt-3 flex items-start gap-3">
        <h1 className="min-w-0 font-mono text-2xl font-semibold tracking-tight break-words sm:text-3xl">
          {cmd.path ? (
            <>
              <span className="text-zinc-400 dark:text-zinc-500">{cmd.full_command.slice(0, -cmd.name.length)}</span>
              {cmd.name}
            </>
          ) : (
            cmd.full_command
          )}
        </h1>
        <CopyButton text={cmd.full_command} className="mt-1.5 shrink-0" />
      </div>
      {cmd.description ? (
        <Description text={cmd.description} />
      ) : (
        <p className="mt-3 text-sm text-zinc-400 italic">No description available for this command.</p>
      )}
    </header>
  );
}

/** Some scraped "descriptions" are really flag synopses ("[--disk=...] [--zone=ZONE]"); show those as code, collapsed. */
function Description({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const synopsis = /^\s*(\[|--|<)/.test(text) || (text.match(/\[--/g)?.length ?? 0) > 3;
  const long = text.length > 300;
  return (
    <div className="mt-3 max-w-3xl">
      {synopsis && <p className="mb-1.5 text-xs font-semibold tracking-wider text-zinc-500 uppercase">Synopsis</p>}
      <div className={synopsis ? "rounded-lg bg-zinc-50 p-3 dark:bg-zinc-900" : ""}>
        <p
          className={
            synopsis
              ? `font-mono text-xs leading-relaxed break-words text-zinc-600 dark:text-zinc-400 ${!expanded && long ? "line-clamp-3" : ""}`
              : `text-[15px] leading-relaxed text-pretty text-zinc-600 dark:text-zinc-400 ${!expanded && long ? "line-clamp-4" : ""}`
          }
        >
          {text}
        </p>
      </div>
      {long && (
        <button
          onClick={() => setExpanded((e) => !e)}
          className="mt-1.5 text-sm font-medium text-sky-600 hover:underline dark:text-sky-400"
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}

/* ─────────────────────────── Group (service / subgroup) ─────────────────────────── */

const plural = (n: number, word: string) => `${fmt(n)} ${word}${n === 1 ? "" : "s"}`;

function describeChildren(cmd: CommandDetail, isRoot: boolean) {
  const groups = cmd.subcommands.filter((s) => s.is_group).length;
  const leaves = cmd.subcommands.length - groups;
  const parts = [
    groups ? plural(groups, isRoot ? "service" : "group") : "",
    leaves ? plural(leaves, isRoot ? "top-level command" : "command") : "",
  ].filter(Boolean);
  return isRoot ? parts.join(" · ") : `Command group · ${parts.join(" · ")}`;
}

function GroupView({ cmd }: { cmd: CommandDetail }) {
  const [filter, setFilter] = useState("");
  const items = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return f
      ? cmd.subcommands.filter((s) => s.name.toLowerCase().includes(f) || s.description.toLowerCase().includes(f))
      : cmd.subcommands;
  }, [cmd.subcommands, filter]);
  const groups = items.filter((s) => s.is_group);
  const leaves = items.filter((s) => !s.is_group);
  const isRoot = !cmd.path;

  return (
    <>
      <Header cmd={cmd} kind={describeChildren(cmd, isRoot)} />

      <div className="sticky top-14 z-10 -mx-4 mt-8 bg-white/85 px-4 py-3 backdrop-blur-xl sm:-mx-8 sm:px-8 dark:bg-zinc-950/85">
        <div className="relative max-w-md">
          <Filter className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={`Filter ${cmd.subcommands.length} ${isRoot ? "services and commands" : "subcommands"}…`}
            className="input pl-9"
          />
        </div>
      </div>

      {groups.length > 0 && (
        <Section title={isRoot ? "Services" : "Groups"} count={groups.length}>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {groups.map((s) => (
              <Link key={s.id} to={commandHref(s.provider, s.path)} className="card card-hover group flex flex-col p-4">
                <div className="flex items-center gap-2">
                  <NodeIcon name={s.name} isGroup provider={s.provider} />
                  <span className="truncate font-mono text-[13.5px] font-medium">
                    <Highlight text={s.name} query={filter} />
                  </span>
                  <span className="ml-auto shrink-0 text-xs text-zinc-400 tabular-nums">{s.child_count}</span>
                </div>
                {s.description && <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-zinc-500">{s.description}</p>}
              </Link>
            ))}
          </div>
        </Section>
      )}

      {leaves.length > 0 && (
        <Section title="Commands" count={leaves.length}>
          <div className="card divide-y divide-zinc-100 overflow-hidden dark:divide-zinc-800/80">
            {leaves.map((s) => (
              <Link
                key={s.id}
                to={commandHref(s.provider, s.path)}
                className="group flex items-baseline gap-4 px-4 py-3 transition hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
              >
                <span className="flex w-56 shrink-0 items-center gap-2.5 self-center sm:w-64">
                  <NodeIcon name={s.name} isGroup={false} provider={s.provider} />
                  <span className="truncate font-mono text-[13px] font-medium text-sky-700 group-hover:underline dark:text-sky-400">
                    <Highlight text={s.name} query={filter} />
                  </span>
                </span>
                <span className="line-clamp-1 min-w-0 flex-1 text-sm text-zinc-500">
                  {s.description || <span className="italic opacity-60">No description</span>}
                </span>
                <ChevronRight className="size-4 shrink-0 self-center text-zinc-300 transition group-hover:translate-x-0.5 group-hover:text-zinc-500 dark:text-zinc-700" />
              </Link>
            ))}
          </div>
        </Section>
      )}

      {items.length === 0 && (
        <div className="mt-6">
          <EmptyState icon={<Filter className="size-7" />} title={`Nothing matches “${filter}”`} />
        </div>
      )}
    </>
  );
}

/** Small tinted tile that says what a node is about (storage, network, …) or what a command does (list, create, …). */
function NodeIcon({ name, isGroup, provider }: { name: string; isGroup: boolean; provider: string }) {
  const Icon = commandIcon(name, isGroup);
  const color = meta(provider).color;
  return (
    <span
      className="grid size-6 shrink-0 place-items-center rounded-md"
      style={{ backgroundColor: `${color}22`, color }}
      aria-hidden
    >
      <Icon className="size-3.5" />
    </span>
  );
}

/* ─────────────────────────── Leaf command ─────────────────────────── */

/* Command builder helpers. gcloud writes toggles as "--[no-]flag"; tick means the positive form. */
const flagOf = (o: Option) => o.name.replace("[no-]", "");
const isBoolean = (o: Option) => (!!o.type && /^bool/i.test(o.type)) || o.name.includes("[no-]");
const placeholderOf = (o: Option) => (isBoolean(o) ? "" : `<${flagOf(o).replace(/^-+/, "").toLowerCase()}>`);

function LeafView({ cmd }: { cmd: CommandDetail }) {
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<"options" | "compliance">(searchParams.get("tab") === "nist" ? "compliance" : "options");
  // Selection order is preserved so the built command reads in the order you ticked things.
  const [selected, setSelected] = useState<string[]>(() => cmd.options.filter((o) => o.required).map((o) => o.name));
  const byName = useMemo(() => new Map(cmd.options.map((o) => [o.name, o])), [cmd.options]);
  const chosen = selected.map((n) => byName.get(n)!).filter(Boolean);
  // Copied text is the command plus flags only; <value> placeholders are display hints and never copied.
  const built = [cmd.full_command, ...chosen.map(flagOf)].join(" ");

  const toggle = (name: string) =>
    setSelected((sel) => (sel.includes(name) ? sel.filter((n) => n !== name) : [...sel, name]));

  // Show a floating copy bar once the builder has scrolled out of view.
  const builderRef = useRef<HTMLDivElement>(null);
  const [builderVisible, setBuilderVisible] = useState(true);
  useEffect(() => {
    const el = builderRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setBuilderVisible(e.isIntersecting), { rootMargin: "-56px 0px 0px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <>
      <Header cmd={cmd} kind={`Command · ${cmd.options.length} options`} />

      <div
        ref={builderRef}
        className="mt-7 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 shadow-lg shadow-zinc-950/10 dark:border-zinc-800"
      >
        <div className="flex items-center gap-2 border-b border-white/10 px-4 py-2">
          <div className="flex gap-1.5">
            <span className="size-2.5 rounded-full bg-zinc-700" />
            <span className="size-2.5 rounded-full bg-zinc-700" />
            <span className="size-2.5 rounded-full bg-zinc-700" />
          </div>
          <span className="ml-2 text-xs font-medium text-zinc-400">Command builder</span>
          {chosen.length > 0 && (
            <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300 tabular-nums">
              {chosen.length} {chosen.length === 1 ? "option" : "options"}
            </span>
          )}
          <div className="ml-auto flex items-center gap-1">
            {chosen.length > 0 && (
              <button
                onClick={() => setSelected([])}
                className="rounded-md px-2 py-1 text-xs font-medium text-zinc-400 transition hover:bg-white/10 hover:text-white"
              >
                Clear
              </button>
            )}
            <CopyButton text={built} label="Copy" className="text-zinc-300 hover:bg-white/10 hover:text-white dark:hover:bg-white/10" />
          </div>
        </div>
        <div className="px-4 py-4 font-mono text-[13px] leading-7 break-words text-zinc-100">
          <span className="text-emerald-400 select-none">$ </span>
          <span className="text-sky-300">{cmd.full_command}</span>
          {chosen.map((o) => (
            <span key={o.name}>
              {" "}
              <button
                onClick={() => toggle(o.name)}
                title="Remove from command"
                className="group/arg inline-flex items-center gap-1 rounded px-1 align-baseline transition hover:bg-white/10"
              >
                <span className="text-amber-300 group-hover/arg:line-through">{flagOf(o)}</span>
                {placeholderOf(o) && (
                  <span className="text-zinc-600 italic select-none" title="Value hint, not copied">
                    {placeholderOf(o)}
                  </span>
                )}
                <X className="hidden size-3 text-zinc-500 group-hover/arg:inline" />
              </button>
            </span>
          ))}
          {cmd.options.length > 0 && chosen.length === 0 && (
            <span className="ml-3 font-sans text-xs text-zinc-500 italic select-none">tick options below to add them</span>
          )}
        </div>
      </div>

      <div className="mt-10 flex gap-1 border-b border-zinc-200 dark:border-zinc-800">
        <TabButton active={tab === "options"} onClick={() => setTab("options")} icon={<SquareTerminal className="size-4" />}>
          Options <span className="text-zinc-400 tabular-nums">{cmd.options.length}</span>
        </TabButton>
        <TabButton active={tab === "compliance"} onClick={() => setTab("compliance")} icon={<ShieldCheck className="size-4" />}>
          NIST 800-53 <span className="text-zinc-400 tabular-nums">{cmd.controls.length}</span>
        </TabButton>
      </div>

      <div className="mt-6">
        {tab === "options" ? (
          <OptionsPanel options={cmd.options} selected={selected} onToggle={toggle} />
        ) : (
          <CompliancePanel controls={cmd.controls} />
        )}
      </div>

      {!builderVisible && chosen.length > 0 && (
        <div className="pointer-events-none sticky bottom-4 z-20 mt-6 flex justify-center">
          <div className="pointer-events-auto flex max-w-full items-center gap-3 rounded-xl border border-zinc-700 bg-zinc-900/95 py-2 pr-2 pl-4 shadow-2xl shadow-black/30 backdrop-blur">
            <code className="min-w-0 truncate font-mono text-[12.5px] text-zinc-200">
              <span className="text-emerald-400">$ </span>
              {built}
            </code>
            <span className="shrink-0 rounded-full bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300 tabular-nums">
              {chosen.length}
            </span>
            <CopyButton text={built} label="Copy" className="shrink-0 text-zinc-300 hover:bg-white/10 hover:text-white dark:hover:bg-white/10" />
          </div>
        </div>
      )}
    </>
  );
}

function OptionsPanel({
  options,
  selected,
  onToggle,
}: {
  options: Option[];
  selected: string[];
  onToggle: (name: string) => void;
}) {
  const [filter, setFilter] = useState("");
  const f = filter.trim().toLowerCase();
  const shown = f ? options.filter((o) => o.name.toLowerCase().includes(f) || o.help.toLowerCase().includes(f)) : options;
  const req = shown.filter((o) => o.required);
  const opt = shown.filter((o) => !o.required);

  if (!options.length) {
    return <EmptyState icon={<Terminal className="size-7" />} title="No options">This command takes no flags.</EmptyState>;
  }

  const listProps = { query: f, selected, onToggle };
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        {options.length > 6 && (
          <div className="relative w-full max-w-sm">
            <Filter className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" />
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter options…" className="input pl-9" />
          </div>
        )}
        <p className="text-xs text-zinc-500">Tick options to add them to the command builder.</p>
      </div>
      {req.length > 0 && <OptionList title="Required" options={req} {...listProps} />}
      {opt.length > 0 && <OptionList title={req.length ? "Optional" : "Options"} options={opt} {...listProps} />}
      {shown.length === 0 && <p className="py-8 text-center text-sm text-zinc-500">No options match “{filter}”.</p>}
    </div>
  );
}

function OptionList({
  title,
  options,
  query,
  selected,
  onToggle,
}: {
  title: string;
  options: Option[];
  query: string;
  selected: string[];
  onToggle: (name: string) => void;
}) {
  return (
    <div className="mb-8">
      <h3 className="mb-2 text-xs font-semibold tracking-wider text-zinc-500 uppercase">
        {title} <span className="font-normal text-zinc-400">· {options.length}</span>
      </h3>
      <div className="card divide-y divide-zinc-100 overflow-hidden dark:divide-zinc-800/80">
        {options.map((o) => {
          const on = selected.includes(o.name);
          return (
            <div
              key={o.name}
              role="checkbox"
              aria-checked={on}
              tabIndex={0}
              onClick={() => {
                // Don't toggle when the user was drag-selecting help text to copy it.
                if (window.getSelection()?.toString()) return;
                onToggle(o.name);
              }}
              onKeyDown={(e) => {
                if (e.key === " " || e.key === "Enter") {
                  e.preventDefault();
                  onToggle(o.name);
                }
              }}
              className={`group grid cursor-pointer grid-cols-[auto_1fr] items-start gap-x-3 px-4 py-3 transition select-none sm:grid-cols-[auto_minmax(0,20rem)_1fr] sm:gap-x-6 ${
                on ? "bg-sky-50/70 dark:bg-sky-500/[0.07]" : "hover:bg-zinc-50 dark:hover:bg-zinc-800/30"
              }`}
            >
              <span
                className={`mt-[3px] flex size-4 shrink-0 items-center justify-center rounded border transition ${
                  on
                    ? "border-sky-500 bg-sky-500 text-white"
                    : "border-zinc-300 bg-white group-hover:border-zinc-400 dark:border-zinc-600 dark:bg-zinc-900"
                }`}
              >
                {on && <Check className="size-3" strokeWidth={3} />}
              </span>
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <code className="font-mono text-[13px] font-semibold break-all text-sky-700 dark:text-sky-400">
                  <Highlight text={o.name} query={query} />
                </code>
                {o.aliases.map((a) => (
                  <code key={a} className="font-mono text-xs text-zinc-400">
                    {a}
                  </code>
                ))}
                {o.type && <Badge>{o.type.toLowerCase()}</Badge>}
                {o.required && <Badge tone="rose">required</Badge>}
                <CopyButton text={flagOf(o)} className="-my-1 opacity-0 transition group-hover:opacity-100 focus:opacity-100" />
              </div>
              <p className="col-start-2 min-w-0 text-sm leading-relaxed text-zinc-600 select-text sm:col-start-3 dark:text-zinc-400">
                {o.help ? <Highlight text={o.help} query={query} /> : <span className="text-zinc-400 italic">No description</span>}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CompliancePanel({ controls }: { controls: ControlMapping[] }) {
  if (!controls.length) {
    return (
      <EmptyState icon={<ShieldCheck className="size-7" />} title="No NIST control is mapped to this command">
        No mapping rule covers it. That's expected for commands that don't configure security, such as plain copies or
        listings. If you think a control applies, a reviewer can add it in <code>data/source/control_reviews.csv</code>.
      </EmptyState>
    );
  }
  return (
    <div>
      <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-sky-200 bg-sky-50/70 px-4 py-3 text-sm text-sky-900 dark:border-sky-500/20 dark:bg-sky-500/5 dark:text-sky-200">
        <Info className="mt-0.5 size-4 shrink-0" />
        <p>
          Each control below is mapped by an explicit rule, and the reason is shown. Rules marked <b>unreviewed</b> were
          drafted automatically and haven't been checked by a compliance professional, so don't use them as compliance
          evidence on their own.{" "}
          <Link to="/controls" className="font-medium underline underline-offset-2">Browse all controls</Link>
        </p>
      </div>
      <div className="grid gap-3">
        {controls.map((c, i) => (
          <ControlCard key={c.id} c={c} rank={i + 1} />
        ))}
      </div>
    </div>
  );
}

function ControlCard({ c, rank }: { c: ControlMapping; rank: number }) {
  const [open, setOpen] = useState(rank === 1);
  return (
    <article className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4">
        <Link
          to={`/controls/${c.id}`}
          className="rounded-md bg-zinc-900 px-2 py-0.5 font-mono text-xs font-semibold text-white transition hover:bg-sky-600 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-sky-400"
        >
          {c.id}
        </Link>
        <Link to={`/controls/${c.id}`} className="font-medium hover:text-sky-600 hover:underline dark:hover:text-sky-400">
          {c.title}
        </Link>
        <span className="text-xs text-zinc-500">{c.family}</span>
        {c.withdrawn && <Badge tone="amber">withdrawn in Rev. 5</Badge>}
        <div className="ml-auto flex items-center gap-3">
          <ReviewBadge method={c.method} reviewer={c.reviewer} />
          <span className="text-[11px] font-medium text-zinc-400 tabular-nums" title="Order within this command's controls">#{rank}</span>
          <a
            href={c.nist_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            title="Open the official control text on csrc.nist.gov"
          >
            NIST <ExternalLink className="size-3" />
          </a>
          <button
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="rounded-md p-1 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            aria-label={open ? "Hide details" : "Show details"}
          >
            <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        </div>
      </div>
      {c.reason && (
        <p className="-mt-2 px-4 pb-3 text-sm text-zinc-600 dark:text-zinc-400">
          <span className="font-medium text-zinc-800 dark:text-zinc-200">Why: </span>
          {c.reason}
          {c.review_note && <span className="text-emerald-700 dark:text-emerald-300"> · Reviewer: {c.review_note}</span>}
        </p>
      )}
      {open && (
        <div className="space-y-3 border-t border-zinc-100 px-4 pt-3 pb-4 dark:border-zinc-800/80">
          {c.withdrawn ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
              NIST withdrew this control in SP 800-53 Rev. 5 and moved its intent into other controls. Open the official
              text to see where it went; treat this match with extra caution.
            </p>
          ) : (
            <div>
              <p className="mb-1 text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">Control statement</p>
              <p className="text-sm leading-relaxed whitespace-pre-line text-zinc-700 dark:text-zinc-300">{c.description}</p>
            </div>
          )}
          {c.narrative && <Narrative text={c.narrative} />}
          <div className="flex flex-wrap gap-2 pt-1">
            <Link
              to={`/controls/${c.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium transition hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              <ShieldCheck className="size-3.5" /> Commands for {c.id} in every cloud
            </Link>
            <a
              href={c.nist_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium transition hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              Official NIST text <ExternalLink className="size-3" />
            </a>
          </div>
        </div>
      )}
    </article>
  );
}

function Narrative({ text }: { text: string }) {
  // Narratives look like "Intent: ... Evidence: ..."
  const parts = text.split(/\b(Intent|Evidence):\s*/).filter(Boolean);
  const pairs: { label?: string; body: string }[] = [];
  for (let i = 0; i < parts.length; i++) {
    if ((parts[i] === "Intent" || parts[i] === "Evidence") && parts[i + 1]) {
      pairs.push({ label: parts[i], body: parts[i + 1].trim() });
      i++;
    } else pairs.push({ body: parts[i].trim() });
  }
  return (
    <div className="rounded-lg bg-zinc-50 p-3 text-sm leading-relaxed text-zinc-600 dark:bg-zinc-800/40 dark:text-zinc-400">
      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-violet-600 uppercase dark:text-violet-400">
        <Sparkles className="size-3" /> Note from v1 (AI-generated)
      </div>
      {pairs.map((p, i) => (
        <p key={i} className={i ? "mt-1.5" : ""}>
          {p.label && <span className="font-medium text-zinc-800 dark:text-zinc-200">{p.label}: </span>}
          {p.body}
        </p>
      ))}
    </div>
  );
}

/* ─────────────────────────── bits ─────────────────────────── */

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="mb-3 text-xs font-semibold tracking-wider text-zinc-500 uppercase">
        {title} <span className="font-normal text-zinc-400">· {count}</span>
      </h2>
      {children}
    </section>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`-mb-px flex items-center gap-2 border-b-2 px-3 pb-2.5 text-sm font-medium transition ${
        active
          ? "border-zinc-900 text-zinc-900 dark:border-zinc-100 dark:text-zinc-100"
          : "border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
      }`}
    >
      {icon}
      {children}
    </button>
  );
}

function PageSkeleton() {
  return (
    <div>
      <Skeleton className="h-4 w-40" />
      <Skeleton className="mt-4 h-9 w-2/3" />
      <Skeleton className="mt-4 h-4 w-full max-w-2xl" />
      <Skeleton className="mt-2 h-4 w-1/2" />
      <Skeleton className="mt-8 h-24 w-full rounded-xl" />
      <div className="mt-8 space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-14 w-full rounded-lg" />
        ))}
      </div>
    </div>
  );
}


export function ReviewBadge({ method, reviewer }: { method: "rule" | "reviewed"; reviewer: string | null }) {
  return method === "reviewed" ? (
    <Badge tone="emerald">
      <Check className="mr-1 size-3" strokeWidth={3} />
      Reviewed{reviewer ? ` by ${reviewer}` : ""}
    </Badge>
  ) : (
    <span title="Mapped by a rule that no person has reviewed yet">
      <Badge tone="amber">Rule · unreviewed</Badge>
    </span>
  );
}
