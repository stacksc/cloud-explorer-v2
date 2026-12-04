import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Search } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { Skeleton } from "../components/ui";
import { ProviderMark } from "../components/ui";
import { api } from "../lib/api";
import { fmt } from "../lib/hooks";
import { meta } from "../lib/providers";

const EXAMPLES = ["list buckets", "create kubernetes cluster", "rotate keys", "attach volume", "assign role", "enable logging"];

const POPULAR: { provider: string; path: string }[] = [
  { provider: "aws", path: "s3/cp" },
  { provider: "az", path: "vm/create" },
  { provider: "gcloud", path: "compute/instances/create" },
  { provider: "aws", path: "ec2/describe-instances" },
  { provider: "gcloud", path: "container/clusters/get-credentials" },
  { provider: "az", path: "aks/get-credentials" },
];

export function HomePage() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const { data: providers } = useQuery({ queryKey: ["providers"], queryFn: api.providers });
  const total = providers?.reduce((n, p) => n + p.command_count, 0);

  const submit = (query: string) => query.trim() && navigate(`/search?q=${encodeURIComponent(query.trim())}`);

  return (
    <div>
      <section className="relative overflow-hidden border-b border-zinc-200/80 dark:border-zinc-800/80">
        <div className="bg-grid pointer-events-none absolute inset-0" />
        <div className="pointer-events-none absolute -top-40 left-1/2 h-80 w-[56rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-sky-400/25 via-indigo-400/20 to-fuchsia-400/20 blur-3xl dark:from-sky-500/15 dark:via-indigo-500/15 dark:to-fuchsia-500/10" />

        <div className="relative mx-auto max-w-3xl px-4 pt-20 pb-16 text-center sm:pt-28">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white/70 px-3 py-1 text-xs text-zinc-600 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-400">
            <span className="size-1.5 rounded-full bg-emerald-500" />
            {total ? `${fmt(total)} commands · 7 clouds` : "Loading catalog…"}
          </div>
          <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
            Every cloud CLI,
            <br />
            <span className="bg-gradient-to-r from-sky-500 via-indigo-500 to-fuchsia-500 bg-clip-text text-transparent">
              one place to explore.
            </span>
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-lg text-pretty text-zinc-600 dark:text-zinc-400">
            Browse, search and compare commands across AWS, Azure, Google Cloud, Oracle, Alibaba, IBM and OVHcloud.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit(q);
            }}
            className="group relative mx-auto mt-10 max-w-2xl"
          >
            <div className="absolute -inset-px rounded-2xl bg-gradient-to-r from-sky-500/50 via-indigo-500/50 to-fuchsia-500/50 opacity-0 blur transition group-focus-within:opacity-100" />
            <div className="relative flex items-center rounded-2xl border border-zinc-200 bg-white shadow-lg shadow-zinc-950/5 dark:border-zinc-800 dark:bg-zinc-900">
              <Search className="ml-5 size-5 text-zinc-400" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                autoFocus
                placeholder="What do you want to do? e.g. list buckets"
                className="h-14 flex-1 bg-transparent px-4 text-base outline-none placeholder:text-zinc-400"
                spellCheck={false}
              />
              <button
                type="submit"
                className="mr-2 flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-700 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
              >
                Search <ArrowRight className="size-4" />
              </button>
            </div>
          </form>

          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                onClick={() => submit(ex)}
                className="rounded-full border border-zinc-200 bg-white/60 px-3 py-1 text-sm text-zinc-600 backdrop-blur transition hover:border-zinc-300 hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:text-zinc-100"
              >
                {ex}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14">
        <div className="mb-6 flex items-end justify-between">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">Browse by cloud</h2>
            <p className="mt-1 text-sm text-zinc-500">Drill into any CLI the way you'd type it.</p>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {!providers && Array.from({ length: 7 }).map((_, i) => <Skeleton key={i} className="h-36 rounded-xl" />)}
          {providers?.map((p) => {
            const m = meta(p.id);
            return (
              <Link key={p.id} to={`/${p.id}`} className="card card-hover group relative overflow-hidden p-5">
                <div
                  className="pointer-events-none absolute -top-16 -right-16 size-40 rounded-full opacity-0 blur-2xl transition group-hover:opacity-100"
                  style={{ backgroundColor: `${m.color}22` }}
                />
                <div className="flex items-start justify-between">
                  <ProviderMark id={p.id} size="lg" />
                  <ArrowRight className="size-4 -translate-x-1 text-zinc-400 opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100" />
                </div>
                <h3 className="mt-4 font-semibold">{p.name}</h3>
                <p className="mt-0.5 font-mono text-xs text-zinc-500">{m.tagline}</p>
                <div className="mt-4 flex gap-5 text-sm">
                  <div>
                    <span className="font-semibold tabular-nums">{fmt(p.command_count)}</span>
                    <span className="ml-1 text-zinc-500">commands</span>
                  </div>
                  <div>
                    <span className="font-semibold tabular-nums">{fmt(p.group_count)}</span>
                    <span className="ml-1 text-zinc-500">groups</span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>

        <h2 className="mt-16 mb-4 text-xl font-semibold tracking-tight">Popular commands</h2>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {POPULAR.map((c) => (
            <Link
              key={c.provider + c.path}
              to={`/${c.provider}/${c.path}`}
              className="card card-hover flex items-center gap-3 px-4 py-3 font-mono text-[13px]"
            >
              <ProviderMark id={c.provider} size="sm" />
              <span className="truncate">
                <span className="text-zinc-400">$ </span>
                {c.provider} {c.path.replaceAll("/", " ")}
              </span>
            </Link>
          ))}
        </div>
      </section>

      <footer className="border-t border-zinc-200/80 py-8 text-center text-xs text-zinc-500 dark:border-zinc-800/80">
        Cloud Explorer · data from each provider's CLI reference ·{" "}
        <a href="/docs" className="underline-offset-2 hover:underline">
          API
        </a>
      </footer>
    </div>
  );
}
