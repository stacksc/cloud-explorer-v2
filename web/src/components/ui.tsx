import { Check, Copy } from "lucide-react";
import { useState, type ReactNode } from "react";

import { meta } from "../lib/providers";

export function ProviderMark({ id, size = "md" }: { id: string; size?: "sm" | "md" | "lg" }) {
  const m = meta(id);
  const cls = {
    sm: "h-5 w-8 text-[9px] rounded",
    md: "h-7 w-10 text-[10px] rounded-md",
    lg: "h-11 w-11 text-xs rounded-xl",
  }[size];
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center font-bold tracking-wide ring-1 ring-inset ${cls}`}
      style={{ backgroundColor: `${m.color}1a`, color: m.color, ["--tw-ring-color" as string]: `${m.color}40` }}
    >
      {m.short}
    </span>
  );
}

export function ProviderChip({ id }: { id: string }) {
  const m = meta(id);
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400">
      <span className="size-2 rounded-full" style={{ backgroundColor: m.color }} />
      {m.label}
    </span>
  );
}

export function CopyButton({ text, label, className = "" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  const copy = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1400);
    } catch {
      /* clipboard blocked */
    }
  };
  return (
    <button
      onClick={copy}
      title="Copy to clipboard"
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 ${className}`}
    >
      {done ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
      {label && <span>{done ? "Copied" : label}</span>}
    </button>
  );
}

/** Wrap occurrences of query tokens in <mark>. */
export function Highlight({ text, query }: { text: string; query: string }) {
  const tokens = query.toLowerCase().match(/[\w-]+/g)?.filter((t) => t.length > 1) ?? [];
  if (!tokens.length || !text) return <>{text}</>;
  const re = new RegExp(`(${tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return (
    <>
      {text.split(re).map((part, i) => (i % 2 === 1 ? <mark key={i}>{part}</mark> : part))}
    </>
  );
}

export function Badge({ children, tone = "zinc" }: { children: ReactNode; tone?: "zinc" | "rose" | "sky" | "emerald" | "amber" }) {
  const tones = {
    zinc: "bg-zinc-100 text-zinc-600 ring-zinc-200 dark:bg-zinc-800/80 dark:text-zinc-300 dark:ring-zinc-700",
    rose: "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/25",
    sky: "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:ring-sky-500/25",
    emerald: "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/25",
    amber: "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/25",
  }[tone];
  return (
    <span className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset ${tones}`}>
      {children}
    </span>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-zinc-200/70 dark:bg-zinc-800/70 ${className}`} />;
}

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 px-6 py-14 text-center dark:border-zinc-800">
      <div className="mb-3 text-zinc-400">{icon}</div>
      <p className="font-medium">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-zinc-500">{children}</div>}
    </div>
  );
}
