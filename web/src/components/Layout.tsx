import { Github, Menu, MessageCircleQuestion, Moon, Search, Sun, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useMatch } from "react-router-dom";

import { isMac, useTheme } from "../lib/hooks";
import { PROVIDER_META } from "../lib/providers";
import { AskPanel } from "./AskPanel";
import { CommandPalette } from "./CommandPalette";
import { Sidebar } from "./Sidebar";

export interface LayoutContext {
  openPalette: () => void;
  openAsk: () => void;
}

export function Layout() {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const { dark, toggle } = useTheme();
  const location = useLocation();
  const match = useMatch("/:provider/*");
  const provider = match?.params.provider && PROVIDER_META[match.params.provider] ? match.params.provider : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      } else if (e.key === "/" && !paletteOpen && !(e.target as HTMLElement).closest("input,textarea")) {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paletteOpen]);

  useEffect(() => {
    setDrawerOpen(false);
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  const closeAsk = useCallback(() => setAskOpen(false), []);

  return (
    <div className="min-h-screen">
      <div role="navigation" aria-label="Collect &amp; Crawl" className="border-b border-zinc-200/80 bg-zinc-100 text-xs dark:border-white/5 dark:bg-black/40">
        <div className="mx-auto flex h-8 max-w-[1600px] items-center justify-between gap-4 px-4">
          <a className="text-zinc-600 transition hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white" href="https://collectandcrawl.cloud">
            ← Collect &amp; Crawl home
          </a>
          <span className="hidden text-zinc-500 sm:inline">Cloud Explorer is part of Collect &amp; Crawl: free tools for hobbies and curiosity</span>
        </div>
      </div>
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/80 backdrop-blur-xl dark:border-zinc-800/80 dark:bg-zinc-950/75">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-3 px-4">
          {provider && (
            <button
              onClick={() => setDrawerOpen(true)}
              className="-ml-1 rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 lg:hidden dark:hover:bg-zinc-800"
              aria-label="Open navigation"
            >
              <Menu className="size-5" />
            </button>
          )}
          <Link to="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
            <img src="/favicon.svg" alt="" className="size-7" />
            <span className="hidden sm:inline">Cloud Explorer</span>
          </Link>

          <button
            onClick={() => setPaletteOpen(true)}
            className="group ml-auto flex h-9 w-full max-w-sm items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50/80 px-3 text-sm text-zinc-500 transition hover:border-zinc-300 hover:bg-white sm:ml-6 dark:border-zinc-800 dark:bg-zinc-900/80 dark:hover:border-zinc-700"
          >
            <Search className="size-4" />
            <span className="truncate">Search commands…</span>
            <span className="ml-auto hidden items-center gap-0.5 sm:flex">
              <kbd className="kbd">{isMac ? "⌘" : "Ctrl"}</kbd>
              <kbd className="kbd">K</kbd>
            </span>
          </button>

          <nav className="ml-auto flex items-center gap-1">
            <NavLink to="/controls" className={navCls}>
              Controls
            </NavLink>
            <NavLink to="/how-it-works" className={navCls}>
              How it works
            </NavLink>
            <button
              onClick={() => setAskOpen((o) => !o)}
              className={`mr-1 ml-1 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition ${
                askOpen
                  ? "bg-sky-500 text-white"
                  : "bg-sky-50 text-sky-700 hover:bg-sky-100 dark:bg-sky-500/10 dark:text-sky-300 dark:hover:bg-sky-500/20"
              }`}
            >
              <MessageCircleQuestion className="size-4" />
              <span className="hidden sm:inline">Ask</span>
            </button>
            <button
              onClick={toggle}
              className="rounded-md p-2 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              aria-label="Toggle theme"
            >
              {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
            <a
              href="/docs"
              className="hidden rounded-md px-2.5 py-1.5 text-sm text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 sm:block dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              API
            </a>
            <a
              href="https://github.com/stacksc/cloud-explorer"
              className="rounded-md p-2 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              aria-label="GitHub"
            >
              <Github className="size-4" />
            </a>
          </nav>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1600px]">
        {provider && (
          <aside className="sticky top-14 hidden h-[calc(100vh-3.5rem)] w-72 shrink-0 border-r border-zinc-200/80 lg:block dark:border-zinc-800/80">
            <Sidebar provider={provider} />
          </aside>
        )}
        <main className="min-w-0 flex-1">
          <Outlet context={{ openPalette: () => setPaletteOpen(true), openAsk: () => setAskOpen(true) } satisfies LayoutContext} />
        </main>
      </div>

      {provider && drawerOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-zinc-950/40 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-80 max-w-[85vw] border-r border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950">
            <button
              onClick={() => setDrawerOpen(false)}
              className="absolute top-3 right-3 z-10 rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              aria-label="Close navigation"
            >
              <X className="size-4" />
            </button>
            <Sidebar provider={provider} />
          </div>
        </div>
      )}

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <AskPanel open={askOpen} onClose={closeAsk} />
    </div>
  );
}

const navCls = ({ isActive }: { isActive: boolean }) =>
  `hidden rounded-md px-2.5 py-1.5 text-sm transition md:block ${
    isActive
      ? "text-zinc-900 dark:text-zinc-100"
      : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
  }`;
