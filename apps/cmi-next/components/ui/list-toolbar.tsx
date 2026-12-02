"use client";

// Stat cards and the Filters mega-menu, shared by Pipeline, the On Hold pages
// and the Warranty pages so they look and work the same.
import * as React from "react";
import { CheckCircle2, ChevronDown, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const TONE_CLASS: Record<string, string> = {
  // Early stages: on-brand green chip (was blue) — matches the Pipeline Value accent.
  info: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  accent: "bg-accent/15 text-accent",
  warning: "bg-amber-500/15 text-amber-600 dark:text-amber-300",
  success: "bg-emerald-600/18 text-emerald-700 dark:text-emerald-300",
  danger: "bg-destructive/15 text-destructive",
  muted: "bg-muted text-muted-foreground",
};

export function StatCard({ icon: Icon, label, value, tone }: { icon: LucideIcon; label: string; value: string; tone: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
        <span className={cn("grid h-6 w-6 place-items-center rounded-md", TONE_CLASS[tone])}><Icon className="h-3.5 w-3.5" /></span>
      </div>
      <div className="mt-1.5 text-2xl font-semibold tabular-nums">{value}</div>
    </div>
  );
}

/** The "Filters" button and its panel. Put the columns inside. */
export function FiltersPanel({ count, label, onClear, children }: { count: number; label: string; onClear: () => void; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); }
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") setOpen(false); }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="dialog" aria-expanded={open}
        className={cn("inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border bg-background px-2.5 text-sm transition hover:bg-muted", count ? "border-accent text-accent" : "border-border text-foreground")}>
        <SlidersHorizontal className="h-3.5 w-3.5" />
        Filters
        {count ? <span className="rounded-full bg-accent px-1.5 text-[11px] font-semibold text-accent-foreground">{count}</span> : null}
        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
      </button>
      {open && (
        <div role="dialog" aria-label={label} className="absolute left-0 z-30 mt-1 w-[min(760px,calc(100vw-2rem))] rounded-lg border border-border bg-card shadow-lg">
          <div className="grid max-h-[70vh] gap-4 overflow-y-auto p-4 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
          <div className="flex items-center justify-between border-t border-border px-4 py-2.5">
            <button type="button" className="text-xs font-medium text-accent hover:underline disabled:opacity-40" disabled={!count} onClick={onClear}>Clear all</button>
            <Button size="sm" variant="accent" onClick={() => setOpen(false)}>Done</Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function FilterColumn<V extends string>({ title, options, value, onPick }: { title: string; options: [V, string][]; value: V; onPick: (v: V) => void }) {
  return (
    <div className="min-w-0 space-y-1">
      <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{title}</div>
      <div role="radiogroup" aria-label={title} className="max-h-56 space-y-0.5 overflow-y-auto pr-1">
        {options.map(([v, label]) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onPick(v)}
            className={cn("flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm transition", value === v ? "bg-accent/10 text-accent" : "hover:bg-muted")}>
            <span className="truncate">{label}</span>
            {value === v ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> : null}
          </button>
        ))}
      </div>
    </div>
  );
}
