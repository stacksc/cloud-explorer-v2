import { useQuery } from "@tanstack/react-query";
import {
  ArrowDown, ArrowRight, Boxes, Cpu, Database, FileJson, Globe, MessageCircleQuestion, Search,
  Server, ShieldCheck, SquareTerminal, type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link, useOutletContext } from "react-router-dom";

import type { LayoutContext } from "../components/Layout";
import { ProviderMark } from "../components/ui";
import { api } from "../lib/api";
import { fmt, isMac } from "../lib/hooks";
import { meta } from "../lib/providers";

interface Stage {
  step: string;
  title: string;
  icon: LucideIcon;
  gradient: string;
  iconColor: string;
  items: { label: string; detail: string }[];
}

const STAGES: Stage[] = [
  {
    step: "1",
    title: "Sources",
    icon: FileJson,
    gradient: "from-amber-500/15 to-orange-500/5",
    iconColor: "text-amber-600 dark:text-amber-400",
    items: [
      { label: "7 CLI references", detail: "Every command, flag and help text, scraped from each cloud's CLI" },
      { label: "NIST SP 800-53 Rev. 5.2.0", detail: "Official NIST catalog plus a readable rules file that maps commands to controls, each with a reason" },
    ],
  },
  {
    step: "2",
    title: "Build (offline)",
    icon: Database,
    gradient: "from-sky-500/15 to-cyan-500/5",
    iconColor: "text-sky-600 dark:text-sky-400",
    items: [
      { label: "build_db.py → cloud.db", detail: "One SQLite file with a full-text index. About 5 seconds" },
      { label: "build_embeddings.py", detail: "A small open model turns each command into numbers that capture its meaning" },
      { label: "build_controls.py", detail: "Applies the mapping rules, then human review decisions from a CSV" },
    ],
  },
  {
    step: "3",
    title: "Serve",
    icon: Server,
    gradient: "from-indigo-500/15 to-violet-500/5",
    iconColor: "text-indigo-600 dark:text-indigo-400",
    items: [
      { label: "FastAPI, one container", detail: "Read-only JSON API; answers in milliseconds" },
      { label: "No external services", detail: "No AI provider, no API keys, no per-request cost" },
    ],
  },
  {
    step: "4",
    title: "Explore",
    icon: Globe,
    gradient: "from-emerald-500/15 to-teal-500/5",
    iconColor: "text-emerald-600 dark:text-emerald-400",
    items: [
      { label: "Browse, search & ask", detail: "Tree, ⌘K palette, Ask panel, NIST controls" },
      { label: "Command builder", detail: "Tick flags, copy a ready-to-paste command" },
    ],
  },
];

export function HowItWorksPage() {
  const { openAsk, openPalette } = useOutletContext<LayoutContext>();
  const { data: providers } = useQuery({ queryKey: ["providers"], queryFn: api.providers });
  const total = providers?.reduce((n, p) => n + p.command_count, 0) ?? 0;
  const max = Math.max(...(providers?.map((p) => p.command_count) ?? [1]));
  const mod = isMac ? "⌘" : "Ctrl";

  return (
    <div className="mx-auto max-w-6xl px-4 py-12">
      <header className="max-w-2xl">
        <p className="text-sm font-medium text-sky-600 dark:text-sky-400">How it works</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          From raw CLI help to an explorer you can search by meaning
        </h1>
        <p className="mt-3 text-zinc-600 dark:text-zinc-400">
          Everything runs on one small server. The heavy lifting happens once, offline, so every page and answer is a fast
          lookup.
        </p>
      </header>

      {/* ── Pipeline ── */}
      <section className="mt-12">
        <h2 className="mb-5 text-xs font-semibold tracking-wider text-zinc-500 uppercase">The pipeline</h2>
        <div className="flex flex-col items-stretch gap-3 lg:flex-row lg:items-stretch">
          {STAGES.map((s, i) => (
            <div key={s.step} className="contents">
              <StageCard stage={s} />
              {i < STAGES.length - 1 && (
                <div className="flex items-center justify-center text-zinc-300 dark:text-zinc-700" aria-hidden>
                  <ArrowRight className="hidden size-5 lg:block" />
                  <ArrowDown className="size-5 lg:hidden" />
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* ── Ask flow ── */}
      <section className="mt-16">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xs font-semibold tracking-wider text-zinc-500 uppercase">How Ask finds a command</h2>
            <p className="mt-1 max-w-2xl text-sm text-zinc-600 dark:text-zinc-400">
              Two searches run side by side, one by meaning and one by keywords. Their rankings are merged, and the best
              command per cloud is picked.
            </p>
          </div>
          <button
            onClick={openAsk}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white transition hover:bg-zinc-700 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            <MessageCircleQuestion className="size-4" /> Try Ask
          </button>
        </div>
        <div className="card scroll-thin overflow-x-auto p-4 sm:p-6">
          <AskFlowDiagram />
        </div>
      </section>

      {/* ── Coverage ── */}
      <section className="mt-16">
        <h2 className="mb-1 text-xs font-semibold tracking-wider text-zinc-500 uppercase">What's inside</h2>
        <p className="mb-5 text-sm text-zinc-600 dark:text-zinc-400">
          {total ? `${fmt(total)} commands across ${providers?.length} clouds.` : "Loading…"}
        </p>
        <div className="card space-y-3 p-5">
          {providers?.map((p) => (
            <Link key={p.id} to={`/${p.id}`} className="group grid grid-cols-[9rem_1fr_5rem] items-center gap-3 text-sm sm:grid-cols-[11rem_1fr_9rem]">
              <span className="flex items-center gap-2 truncate">
                <ProviderMark id={p.id} size="sm" />
                <span className="truncate group-hover:underline">{meta(p.id).label}</span>
              </span>
              <span className="h-3 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                <span className="block h-full rounded-full transition group-hover:brightness-110" style={{ width: `${(p.command_count / max) * 100}%`, backgroundColor: meta(p.id).color }} />
              </span>
              <span className="text-right text-xs text-zinc-500 tabular-nums">
                {fmt(p.command_count)} <span className="hidden sm:inline">commands</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* ── Usage ── */}
      <section className="mt-16">
        <h2 className="mb-5 text-xs font-semibold tracking-wider text-zinc-500 uppercase">How to use it</h2>
        <div className="card overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-xs text-zinc-500 dark:bg-zinc-900">
              <tr>
                <th className="px-4 py-3 font-medium">I want to…</th>
                <th className="px-4 py-3 font-medium">Do this</th>
                <th className="hidden px-4 py-3 font-medium sm:table-cell">Shortcut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
              <UsageRow icon={Search} want="Jump to a command I know" how={<>Open the search palette and type part of it, e.g. <Code>s3 cp</Code></>} keys={[mod, "K"]} action={openPalette} />
              <UsageRow icon={MessageCircleQuestion} want="Find a command by describing the task" how={<>Open <b>Ask</b> and write it in plain words, e.g. <Code>rotate an encryption key in azure</Code></>} keys={["Ask"]} action={openAsk} />
              <UsageRow icon={Boxes} want="Compare the same task across clouds" how="Ask shows the closest command in each cloud, side by side" keys={["Ask"]} />
              <UsageRow icon={Globe} want="Browse a CLI like a file tree" how={<>Pick a cloud on the <Link to="/" className="underline underline-offset-2">home page</Link>, then expand services in the sidebar</>} />
              <UsageRow icon={SquareTerminal} want="Build a command to paste" how="On a command page, tick the options you need, then press Copy. Value hints like <zone> are never copied" keys={["Space"]} />
              <UsageRow icon={ShieldCheck} want="See which security controls a command relates to" how={<>Open the <b>NIST 800-53</b> tab on a command, or browse <Link to="/controls" className="underline underline-offset-2">all controls</Link></>} />
              <UsageRow icon={ShieldCheck} want="Find which NIST controls map to a command" how={<>Ask with the full command, e.g. <Code>which controls map to aws s3 cp</Code>. You also get similar commands in other clouds</>} keys={["Ask"]} action={openAsk} />
              <UsageRow icon={Cpu} want="Use the data from code" how={<>Call the JSON API; interactive docs at <a href="/docs" className="underline underline-offset-2">/docs</a></>} />
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function StageCard({ stage }: { stage: Stage }) {
  const Icon = stage.icon;
  return (
    <div className="card relative flex-1 overflow-hidden p-5">
      <div className={`pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b ${stage.gradient}`} />
      <div className="relative">
        <div className="flex items-center gap-3">
          <span className={`flex size-10 items-center justify-center rounded-xl bg-white shadow-sm ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800 ${stage.iconColor}`}>
            <Icon className="size-5" />
          </span>
          <div>
            <p className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">Step {stage.step}</p>
            <h3 className="font-semibold">{stage.title}</h3>
          </div>
        </div>
        <ul className="mt-4 space-y-3">
          {stage.items.map((it) => (
            <li key={it.label}>
              <p className="text-sm font-medium">{it.label}</p>
              <p className="text-xs leading-relaxed text-zinc-500">{it.detail}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Code({ children }: { children: ReactNode }) {
  return <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-[12px] dark:bg-zinc-800">{children}</code>;
}

function UsageRow({ icon: Icon, want, how, keys, action }: { icon: LucideIcon; want: string; how: ReactNode; keys?: string[]; action?: () => void }) {
  return (
    <tr className="align-top">
      <td className="px-4 py-3">
        <span className="flex items-start gap-2.5 font-medium">
          <Icon className="mt-0.5 size-4 shrink-0 text-sky-500" />
          {want}
        </span>
      </td>
      <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">{how}</td>
      <td className="hidden px-4 py-3 whitespace-nowrap sm:table-cell">
        {keys && (
          <button onClick={action} disabled={!action} className="inline-flex items-center gap-1 disabled:cursor-default">
            {keys.map((k) => (
              <kbd key={k} className="kbd">{k}</kbd>
            ))}
          </button>
        )}
      </td>
    </tr>
  );
}

/* Inline SVG so it inherits the page's light/dark theme via Tailwind classes. */
function AskFlowDiagram() {
  const box = "fill-white stroke-zinc-300 dark:fill-zinc-900 dark:stroke-zinc-700";
  const title = "fill-zinc-900 text-[13px] font-semibold dark:fill-zinc-100";
  const sub = "fill-zinc-500 text-[11px]";
  const line = "stroke-zinc-300 dark:stroke-zinc-600";
  return (
    <svg viewBox="0 0 980 260" className="min-w-[820px] w-full" role="img" aria-label="Ask: question, parse, meaning and keyword search, fuse, results">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" className="fill-zinc-400 dark:fill-zinc-500" />
        </marker>
        <linearGradient id="fuse" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#38bdf8" />
          <stop offset="1" stopColor="#6366f1" />
        </linearGradient>
      </defs>

      {/* connectors */}
      <g className={line} strokeWidth="1.5" fill="none" markerEnd="url(#arrow)">
        <path d="M150 130 H188" />
        <path d="M330 130 C360 130 360 62 392 62" />
        <path d="M330 130 C360 130 360 198 392 198" />
        <path d="M572 62 C606 62 606 130 636 130" />
        <path d="M572 198 C606 198 606 130 636 130" />
        <path d="M756 130 H792" />
      </g>

      {/* 1 question */}
      <rect x="10" y="95" width="140" height="70" rx="14" className={box} />
      <text x="80" y="124" textAnchor="middle" className={title}>Your question</text>
      <text x="80" y="143" textAnchor="middle" className={sub}>“list storage buckets”</text>

      {/* 2 parse */}
      <rect x="190" y="88" width="140" height="84" rx="14" className={box} />
      <text x="260" y="116" textAnchor="middle" className={title}>Understand</text>
      <text x="260" y="135" textAnchor="middle" className={sub}>clouds named → filter</text>
      <text x="260" y="151" textAnchor="middle" className={sub}>AC-2 style ids → controls</text>

      {/* 3a meaning */}
      <rect x="394" y="22" width="178" height="80" rx="14" className="fill-sky-50 stroke-sky-300 dark:fill-sky-500/10 dark:stroke-sky-500/40" />
      <text x="483" y="50" textAnchor="middle" className={title}>Meaning search</text>
      <text x="483" y="69" textAnchor="middle" className={sub}>local model, ~2 ms on CPU</text>
      <text x="483" y="85" textAnchor="middle" className={sub}>“storage” ≈ “bucket”</text>

      {/* 3b keywords */}
      <rect x="394" y="158" width="178" height="80" rx="14" className="fill-amber-50 stroke-amber-300 dark:fill-amber-500/10 dark:stroke-amber-500/40" />
      <text x="483" y="186" textAnchor="middle" className={title}>Keyword search</text>
      <text x="483" y="205" textAnchor="middle" className={sub}>SQLite full-text index</text>
      <text x="483" y="221" textAnchor="middle" className={sub}>exact words & flag names</text>

      {/* 4 fuse */}
      <rect x="638" y="92" width="118" height="76" rx="38" fill="url(#fuse)" />
      <text x="697" y="126" textAnchor="middle" className="fill-white text-[13px] font-semibold">Merge</text>
      <text x="697" y="144" textAnchor="middle" className="fill-white/80 text-[11px]">rank fusion</text>

      {/* 5 results */}
      <rect x="794" y="40" width="176" height="180" rx="14" className={box} />
      <text x="882" y="66" textAnchor="middle" className={title}>Answer</text>
      {[
        { y: 92, c: "#34A853", t: "gcloud storage ls" },
        { y: 120, c: "#FF9900", t: "aws s3 ls" },
        { y: 148, c: "#E5484D", t: "oci os bucket list" },
      ].map((r) => (
        <g key={r.y}>
          <rect x="808" y={r.y - 13} width="148" height="20" rx="5" className="fill-zinc-50 dark:fill-zinc-800/80" />
          <circle cx="819" cy={r.y - 3} r="4" fill={r.c} />
          <text x="829" y={r.y + 1} className="fill-zinc-700 font-mono text-[9.5px] dark:fill-zinc-300">{r.t}</text>
        </g>
      ))}
      <text x="882" y="182" textAnchor="middle" className={sub}>best per cloud</text>
      <text x="882" y="198" textAnchor="middle" className={sub}>+ related commands & controls</text>
    </svg>
  );
}
