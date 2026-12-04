import { useQuery } from "@tanstack/react-query";
import { Check, ChevronsUpDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { api } from "../lib/api";
import { fmt } from "../lib/hooks";
import { meta, PROVIDER_META } from "../lib/providers";
import { ProviderMark } from "./ui";

/** Themed replacement for a native <select>: provider marks, command counts, keyboard support. */
export function ProviderSelect({ value }: { value: string }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ids = Object.keys(PROVIDER_META);
  const [active, setActive] = useState(ids.indexOf(value));
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { data: providers } = useQuery({ queryKey: ["providers"], queryFn: api.providers });
  const counts = Object.fromEntries(providers?.map((p) => [p.id, p.command_count]) ?? []);

  useEffect(() => {
    if (!open) return;
    setActive(ids.indexOf(value));
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const choose = (id: string) => {
    setOpen(false);
    buttonRef.current?.focus();
    if (id !== value) navigate(`/${id}`);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (a + 1) % ids.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a - 1 + ids.length) % ids.length);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      choose(ids[active]);
    } else if (e.key === "Escape" || e.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div ref={rootRef} className="relative" onKeyDown={onKeyDown}>
      <button
        ref={buttonRef}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="input flex cursor-pointer items-center gap-2.5 py-2 text-left font-medium"
      >
        <ProviderMark id={value} size="sm" />
        <span className="flex-1 truncate">{meta(value).label}</span>
        <ChevronsUpDown className="size-4 text-zinc-400" />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label="Cloud provider"
          className="absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-xl border border-zinc-200 bg-white p-1 shadow-xl shadow-zinc-950/10 dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-black/40"
        >
          {ids.map((id, i) => (
            <li
              key={id}
              role="option"
              aria-selected={id === value}
              onMouseMove={() => setActive(i)}
              onClick={() => choose(id)}
              className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm ${
                i === active ? "bg-zinc-100 dark:bg-zinc-800" : ""
              }`}
            >
              <ProviderMark id={id} size="sm" />
              <span className={`flex-1 truncate ${id === value ? "font-medium" : "text-zinc-700 dark:text-zinc-300"}`}>
                {meta(id).label}
              </span>
              {counts[id] != null && <span className="text-xs text-zinc-400 tabular-nums">{fmt(counts[id])}</span>}
              <Check className={`size-3.5 text-sky-500 ${id === value ? "" : "invisible"}`} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
