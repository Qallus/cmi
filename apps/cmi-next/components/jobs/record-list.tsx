"use client";

// One list page for records that are off the board: Jobs → On Hold, Jobs →
// Warranty and Pipeline → On Hold. List, table and card views, search, filters.
import * as React from "react";
import Link from "next/link";
import { LayoutGrid, List as ListIcon, Search, Table as TableIcon } from "lucide-react";
import { Select } from "@/components/ui/input";
import { CountPill, TitleRow } from "@/components/ui/page-header-bits";
import { cn } from "@/lib/utils";

export type RecordRow = {
  id: string;
  href: string;
  title: string;
  number: string | null;
  badge?: React.ReactNode;
  /** Same order and labels in every row. */
  facts: { label: string; value: React.ReactNode }[];
  search: string;
  /** Values the filters match, by filter key. */
  tags: Record<string, string | string[] | null>;
  action?: React.ReactNode;
};
export type RecordFilter = { key: string; label: string; options: { value: string; label: string }[] };

const VIEWS = [{ key: "list", label: "List", icon: ListIcon }, { key: "table", label: "Table", icon: TableIcon }, { key: "card", label: "Card", icon: LayoutGrid }] as const;
type View = (typeof VIEWS)[number]["key"];

/** Filter options from the values the rows actually have. */
export function optionsFrom(values: (string | null | undefined)[]): { value: string; label: string }[] {
  return [...new Set(values.filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b)).map((v) => ({ value: v, label: v }));
}

export function PageTabs({ tabs, active }: { tabs: { key: string; label: string; href: string; count?: number }[]; active: string }) {
  return (
    <div className="mt-3 flex gap-1 overflow-x-auto">
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} aria-current={t.key === active ? "page" : undefined}
          className={cn("shrink-0 rounded-md px-3 py-1.5 text-sm font-medium transition", t.key === active ? "bg-accent/15 text-accent" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
          {t.label}{t.count !== undefined ? <span className="ml-1.5 text-xs opacity-70">{t.count}</span> : null}
        </Link>
      ))}
    </div>
  );
}

export function RecordList({ eyebrow, title, blurb, noun, tabs, subTabs, rows, filters, empty }: {
  eyebrow: string; title: string; blurb: string; noun: string;
  tabs: React.ReactNode; subTabs?: React.ReactNode; rows: RecordRow[]; filters: RecordFilter[]; empty: string;
}) {
  const [view, setView] = React.useState<View>("list");
  const [q, setQ] = React.useState("");
  const [picked, setPicked] = React.useState<Record<string, string>>({});
  const wordsIn = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = rows.filter((r) => {
    if (!wordsIn.every((w) => r.search.toLowerCase().includes(w))) return false;
    return filters.every((f) => {
      const want = picked[f.key];
      if (!want) return true;
      const have = r.tags[f.key];
      return Array.isArray(have) ? have.includes(want) : have === want;
    });
  });
  const filtering = !!q.trim() || Object.values(picked).some(Boolean);
  const cols = rows[0]?.facts.map((f) => f.label) ?? [];

  return (
    <div className="flex h-[calc(100vh-56px)] flex-col">
      <div className="border-b border-border bg-card px-4 py-4 md:px-6">
        <div className="text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground">{eyebrow}</div>
        <TitleRow><h1 className="font-display text-2xl font-semibold tracking-tight">{title}</h1><CountPill count={shown.length} noun={noun} /></TitleRow>
        <p className="mt-1 text-sm text-muted-foreground">{blurb}</p>
        {tabs}
        {subTabs}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" aria-label={`Search ${noun}s`} className="h-8 w-full rounded-md border border-border bg-background pl-8 pr-3 text-[16px] outline-none focus:border-accent md:text-sm" />
          </div>
          {filters.filter((f) => f.options.length).map((f) => (
            <div key={f.key} className="w-40"><Select value={picked[f.key] ?? ""} aria-label={f.label} onChange={(e) => setPicked((p) => ({ ...p, [f.key]: e.target.value }))}>
              <option value="">{f.label}: all</option>
              {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select></div>
          ))}
          {filtering && <button type="button" onClick={() => { setQ(""); setPicked({}); }} className="text-xs text-accent hover:underline">Clear</button>}
          <div className="ml-auto flex overflow-hidden rounded-md border border-border">
            {VIEWS.map((v) => (
              <button key={v.key} type="button" onClick={() => setView(v.key)} aria-pressed={view === v.key} title={v.label}
                className={cn("flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium", view === v.key ? "bg-accent/15 text-accent" : "text-muted-foreground hover:text-foreground")}>
                <v.icon className="h-3.5 w-3.5" /> <span className="hidden sm:inline">{v.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        {shown.length === 0 ? (
          <div className="px-4 py-12 text-center text-sm text-muted-foreground">{filtering ? "Nothing matches the search and filters." : empty}</div>
        ) : view === "table" ? (
          <table className="w-full min-w-[820px] text-sm">
            <thead className="sticky top-0 bg-card"><tr className="border-b border-border text-left">
              {["Name", "Number", ...cols, ""].map((h, i) => <th key={i} className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-border">
              {shown.map((r) => (
                <tr key={r.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3"><Link href={r.href} className="font-medium hover:text-accent">{r.title}</Link> {r.badge}</td>
                  <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{r.number ?? "—"}</td>
                  {r.facts.map((f) => <td key={f.label} className="px-4 py-3 text-muted-foreground">{f.value ?? "—"}</td>)}
                  <td className="px-4 py-3 text-right">{r.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className={view === "card" ? "grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" : "divide-y divide-border"}>
            {shown.map((r) => (
              <div key={r.id} className={view === "card" ? "flex flex-col rounded-xl border border-border bg-card p-4" : "flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 hover:bg-muted/30 md:px-6"}>
                <div className="min-w-0 flex-1 basis-56">
                  <Link href={r.href} className="font-medium hover:text-accent">{r.title}</Link> {r.badge}
                  {r.number && <div className="truncate font-mono text-[11px] text-muted-foreground">{r.number}</div>}
                </div>
                <dl className={view === "card" ? "mt-3 space-y-1 text-xs" : "flex flex-wrap gap-x-6 gap-y-1 text-xs"}>
                  {r.facts.map((f) => <div key={f.label} className={view === "card" ? "flex justify-between gap-3" : ""}><dt className="text-muted-foreground">{f.label}</dt><dd className="font-medium">{f.value ?? "—"}</dd></div>)}
                </dl>
                {r.action && <div className={view === "card" ? "mt-3" : "ml-auto"}>{r.action}</div>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
