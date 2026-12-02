"use client";

// One list page for records that are off the board: Jobs → On Hold, Jobs →
// Warranty and Pipeline → On Hold. Same header, toolbar and views as Pipeline:
// List, Table, Card, Kanban, Calendar and Map.
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown, ArrowUp, CalendarDays, ChevronLeft, ChevronRight, Columns3, LayoutGrid, List as ListIcon, Map as MapIcon, Search, Table2, type LucideIcon,
} from "lucide-react";
import { Input, Select } from "@/components/ui/input";
import { FilterColumn, FiltersPanel, StatCard } from "@/components/ui/list-toolbar";
import { CountPill, StatsToggle, TitleRow, useStatsVisible } from "@/components/ui/page-header-bits";
import { PinMap, type MapPin } from "@/components/ui/pin-map";
import { useColumnPrefs, ViewOptions, ViewSwitcher, type ColumnDef } from "@/components/ui/view-options";
import { cn } from "@/lib/utils";

export type Fact = { label: string; value: React.ReactNode; /** What it sorts by; blank goes last. */ sort?: string | number | null };
export type RecordRow = {
  id: string;
  href: string;
  title: string;
  number: string | null;
  badge?: React.ReactNode;
  /** Same labels in the same order in every row. */
  facts: Fact[];
  search: string;
  /** Values the filters match, by filter key. */
  tags: Record<string, string | string[] | null>;
  /** Its Kanban column. */
  group: string;
  /** Its day on the calendar (YYYY-MM-DD). */
  date: string | null;
  lat?: number | null;
  lng?: number | null;
  address?: string | null;
  action?: React.ReactNode;
};
export type RecordFilter = { key: string; label: string; options: { value: string; label: string }[] };
export type RecordStat = { icon: LucideIcon; label: string; value: string; tone: string };

const VIEWS = [
  { key: "list", label: "List", icon: ListIcon }, { key: "table", label: "Table", icon: Table2 }, { key: "card", label: "Card", icon: LayoutGrid },
  { key: "kanban", label: "Kanban", icon: Columns3 }, { key: "calendar", label: "Calendar", icon: CalendarDays }, { key: "map", label: "Map", icon: MapIcon },
] as const;
type View = (typeof VIEWS)[number]["key"];

/** Filter options from the values the rows actually have. */
export function optionsFrom(values: (string | null | undefined)[]): { value: string; label: string }[] {
  return [...new Set(values.filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b)).map((v) => ({ value: v, label: v }));
}

export function PageTabs({ tabs, active }: { tabs: { key: string; label: string; href: string; count?: number }[]; active: string }) {
  return (
    <div className="mt-3 flex gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} aria-current={t.key === active ? "page" : undefined}
          className={cn("shrink-0 rounded-md px-3 py-1.5 text-sm font-medium transition", t.key === active ? "bg-accent/15 text-accent" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
          {t.label}{t.count !== undefined ? <span className="ml-1.5 text-xs opacity-70">{t.count}</span> : null}
        </Link>
      ))}
    </div>
  );
}

type Sort = { key: string; dir: "asc" | "desc" };
const sortValue = (r: RecordRow, key: string): string | number | null => {
  if (key === "Name") return r.title;
  if (key === "Job #") return r.number;
  const f = r.facts.find((x) => x.label === key);
  return f?.sort !== undefined ? f.sort : typeof f?.value === "string" && f.value !== "—" ? f.value : null;
};
function sortRows(rows: RecordRow[], { key, dir }: Sort): RecordRow[] {
  const flip = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, key), y = sortValue(b, key);
    const noX = x === null || x === "", noY = y === null || y === "";
    if (noX || noY) return noX && noY ? a.title.localeCompare(b.title) : noX ? 1 : -1;
    const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: "base" });
    return flip * c || a.title.localeCompare(b.title);
  });
}

export function RecordList({ pageKey, eyebrow, title, blurb, noun, tabs, subTabs, stats, rows, groups, dateLabel, today, columns, filters, empty }: {
  /** Remembers the view and columns for this page. */
  pageKey: string;
  eyebrow: string; title: string; blurb: string; noun: string;
  tabs: React.ReactNode; subTabs?: React.ReactNode; stats: RecordStat[];
  rows: RecordRow[]; groups: string[]; dateLabel: string; today: string;
  /** The fact labels, in order. */
  columns: string[];
  filters: RecordFilter[]; empty: string;
}) {
  const router = useRouter();
  const viewKey = `cmi.${pageKey}.view`;
  const [view, setViewState] = React.useState<View>("list");
  const [q, setQ] = React.useState("");
  const [picked, setPicked] = React.useState<Record<string, string>>({});
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [sort, setSort] = React.useState<Sort>({ key: "Job #", dir: "asc" });
  const { shown: showStats, toggle: toggleStats } = useStatsVisible(pageKey, true);
  const columnKey = columns.join("|");
  const all = React.useMemo<ColumnDef<string>[]>(() => columnKey.split("|").map((c) => ({ key: c, label: c, default: true })), [columnKey]);
  const prefs = useColumnPrefs(`cmi.${pageKey}.columns`, all);

  React.useEffect(() => {
    try {
      const v = window.localStorage.getItem(viewKey);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore of the saved view
      if (VIEWS.some((x) => x.key === v)) setViewState(v as View);
    } catch { /* storage unavailable */ }
  }, [viewKey]);
  function setView(v: View) {
    setViewState(v);
    try { window.localStorage.setItem(viewKey, v); } catch { /* storage unavailable */ }
  }

  const shown = React.useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return sortRows(rows.filter((r) => {
      const text = r.search.toLowerCase();
      if (!words.every((w) => text.includes(w))) return false;
      if (from && (!r.date || r.date < from)) return false;
      if (to && (!r.date || r.date > to)) return false;
      return Object.entries(picked).every(([key, want]) => {
        if (want === "all") return true;
        const have = r.tags[key];
        return Array.isArray(have) ? have.includes(want) : have === want;
      });
    }), sort);
  }, [rows, q, from, to, picked, sort]);
  const pins = React.useMemo<MapPin[]>(() => shown.filter((r) => r.lat != null && r.lng != null).map((r) => ({
    id: r.id, lat: Number(r.lat), lng: Number(r.lng), title: r.title, lines: [r.number, r.address].filter((x): x is string => !!x),
  })), [shown]);
  const open = React.useCallback((id: string) => { const r = rows.find((x) => x.id === id); if (r) router.push(r.href); }, [rows, router]);

  const count = Object.values(picked).filter((v) => v !== "all").length + (from || to ? 1 : 0);
  const clear = () => { setPicked({}); setFrom(""); setTo(""); };
  const onSort = (key: string) => setSort((s) => ({ key, dir: s.key === key && s.dir === "asc" ? "desc" : "asc" }));
  const cols = prefs.columns;
  const factsOf = (r: RecordRow) => r.facts.filter((f) => cols.includes(f.label));
  const sortKeys = ["Job #", "Name", ...columns];

  return (
    <div className="flex h-[calc(100vh-56px)] flex-col overflow-y-auto md:overflow-hidden">
      <div className="shrink-0 border-b border-border bg-card px-4 py-4 md:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground">{eyebrow}</div>
            <TitleRow><h1 className="font-display text-2xl font-semibold tracking-tight">{title}</h1><CountPill count={shown.length} noun={noun} /></TitleRow>
            <p className="mt-1 text-sm text-muted-foreground">{blurb}</p>
          </div>
          <StatsToggle shown={showStats} onToggle={toggleStats} />
        </div>
        {tabs}
        {subTabs}
        {showStats ? <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">{stats.map((s) => <StatCard key={s.label} {...s} />)}</div> : null}
      </div>

      <div className="shrink-0 border-b border-border px-4 py-2.5 md:px-6">
        <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
          <div className="relative w-[200px] shrink-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${noun}s…`} aria-label={`Search ${noun}s`}
              className="h-8 w-full rounded-md border border-border bg-background pl-8 pr-3 text-sm outline-none focus:border-accent" />
          </div>
          <FiltersPanel count={count} label={`Filter ${noun}s`} onClear={clear}>
            {filters.map((f) => (
              <FilterColumn key={f.key} title={f.label} value={picked[f.key] ?? "all"} onPick={(v) => setPicked((p) => ({ ...p, [f.key]: v }))}
                options={[["all", "All"], ...f.options.map((o) => [o.value, o.label] as [string, string])]} />
            ))}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{dateLabel}</div>
              <label className="block space-y-1 text-xs text-muted-foreground">From<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
              <label className="block space-y-1 text-xs text-muted-foreground">To<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
            </div>
          </FiltersPanel>
          <Select value={sort.key} onChange={(e) => setSort({ key: e.target.value, dir: "asc" })} className="w-[150px] [&>button]:h-8" aria-label={`Sort ${noun}s`}>
            {sortKeys.map((k) => <option key={k} value={k}>Sort: {k}</option>)}
          </Select>
          <div className="ml-auto flex items-center gap-2">
            <ViewOptions all={all} columns={cols} onChange={prefs.setColumns} defaults={prefs.defaults} pinned={["Job #", "Name"]}
              disabled={!["list", "table", "card"].includes(view)} disabledHint="View options apply to the List, Table and Card views" />
            <ViewSwitcher views={VIEWS as unknown as { key: View; label: string; icon: LucideIcon }[]} value={view} onChange={setView} />
          </div>
        </div>
      </div>

      <div className="flex-1 px-4 py-4 md:overflow-auto md:px-6">
        {shown.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">{q.trim() || count ? "Nothing matches the search and filters." : empty}</div>
        ) : view === "table" ? (
          <TableView rows={shown} columns={cols} facts={factsOf} sort={sort} onSort={onSort} />
        ) : view === "card" ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {shown.map((r) => (
              <div key={r.id} className="flex flex-col rounded-xl border border-border bg-card p-4 transition hover:border-accent/50">
                <Title r={r} />
                <dl className="mt-3 space-y-1 border-t border-border pt-3 text-xs">
                  {factsOf(r).map((f) => <div key={f.label} className="flex justify-between gap-3"><dt className="shrink-0 text-muted-foreground">{f.label}</dt><dd className="min-w-0 truncate text-right font-medium">{f.value ?? "—"}</dd></div>)}
                </dl>
                {r.action ? <div className="mt-auto pt-3">{r.action}</div> : null}
              </div>
            ))}
          </div>
        ) : view === "kanban" ? (
          <KanbanView rows={shown} groups={groups} />
        ) : view === "calendar" ? (
          <CalendarView rows={shown} label={dateLabel} today={today} />
        ) : view === "map" ? (
          <div className="space-y-2">
            <PinMap pins={pins} onOpen={open} openLabel={`Open ${noun}`} />
            <p className="text-[11px] text-muted-foreground">{pins.length} of {shown.length} {noun}s on the map.{pins.length < shown.length ? ` ${shown.length - pins.length} without a mapped address: add one to place it.` : ""}</p>
          </div>
        ) : (
          <div className="divide-y divide-border rounded-lg border border-border bg-card">
            {shown.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 hover:bg-muted/30">
                <div className="min-w-0 flex-1 basis-56"><Title r={r} /></div>
                <dl className="flex flex-wrap gap-x-6 gap-y-1 text-xs">
                  {factsOf(r).map((f) => <div key={f.label}><dt className="text-muted-foreground">{f.label}</dt><dd className="max-w-56 truncate font-medium">{f.value ?? "—"}</dd></div>)}
                </dl>
                {r.action ? <div className="ml-auto">{r.action}</div> : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Title({ r }: { r: RecordRow }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2"><Link href={r.href} className="font-medium hover:text-accent">{r.title}</Link>{r.badge}</div>
      {r.number ? <div className="truncate font-mono text-[11px] text-muted-foreground">{r.number}</div> : null}
    </>
  );
}

function TableView({ rows, columns, facts, sort, onSort }: { rows: RecordRow[]; columns: string[]; facts: (r: RecordRow) => Fact[]; sort: Sort; onSort: (k: string) => void }) {
  const hasAction = rows.some((r) => r.action);
  return (
    <div className="relative overflow-x-auto rounded-lg border border-border bg-card">
      <table className="w-full min-w-[860px] text-sm">
        <thead><tr className="border-b border-border text-left">
          {["Job #", "Name", ...columns].map((c) => {
            const on = sort.key === c;
            return (
              <th key={c} aria-sort={on ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className="px-4 py-3">
                <button type="button" onClick={() => onSort(c)} className={cn("inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.1em] hover:text-foreground", on ? "text-accent" : "text-muted-foreground")}>
                  {c}{on ? (sort.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />) : null}
                </button>
              </th>
            );
          })}
          {hasAction ? <th className="px-4 py-3"><span className="sr-only">Actions</span></th> : null}
        </tr></thead>
        <tbody className="divide-y divide-border">
          {rows.map((r) => (
            <tr key={r.id} className="hover:bg-muted/30">
              <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{r.number ?? "—"}</td>
              <td className="px-4 py-3"><Link href={r.href} className="font-medium hover:text-accent">{r.title}</Link> {r.badge}</td>
              {facts(r).map((f) => <td key={f.label} className="px-4 py-3 text-muted-foreground">{f.value ?? "—"}</td>)}
              {hasAction ? <td className="px-4 py-3">{r.action}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function KanbanView({ rows, groups }: { rows: RecordRow[]; groups: string[] }) {
  // A row in a column that isn't listed still gets one, so nothing disappears.
  const cols = [...groups, ...[...new Set(rows.map((r) => r.group))].filter((g) => !groups.includes(g))];
  return (
    <div className="flex gap-3 overflow-x-auto pb-2">
      {cols.map((g) => {
        const list = rows.filter((r) => r.group === g);
        return (
          <section key={g} aria-label={g} className="flex w-72 shrink-0 flex-col rounded-lg border border-border bg-muted/20">
            <div className="flex items-center justify-between border-b border-border px-3 py-2 text-sm font-medium">{g}<span className="text-[11px] text-muted-foreground">{list.length}</span></div>
            <div className="flex-1 space-y-2 p-2">
              {list.map((r) => (
                <div key={r.id} className="rounded-md border border-border bg-card p-2.5 text-sm shadow-sm transition hover:border-accent/50">
                  <Title r={r} />
                  <div className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">{r.facts.slice(0, 3).map((f) => <div key={f.label} className="truncate">{f.label}: {f.value ?? "—"}</div>)}</div>
                  {r.action ? <div className="mt-2">{r.action}</div> : null}
                </div>
              ))}
              {list.length === 0 ? <div className="rounded-md border border-dashed border-border px-2 py-6 text-center text-[11px] text-muted-foreground">Empty</div> : null}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function CalendarView({ rows, label, today }: { rows: RecordRow[]; label: string; today: string }) {
  const start = () => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 });
  const [cursor, setCursor] = React.useState(start);
  const byDay = new Map<string, RecordRow[]>();
  for (const r of rows) if (r.date) byDay.set(r.date, [...(byDay.get(r.date) ?? []), r]);
  const undated = rows.filter((r) => !r.date);
  const first = new Date(Date.UTC(cursor.y, cursor.m, 1));
  const days = Array.from({ length: 42 }, (_, n) => new Date(Date.UTC(cursor.y, cursor.m, 1 - first.getUTCDay() + n)));
  const shift = (n: number) => setCursor((c) => { const d = new Date(Date.UTC(c.y, c.m + n, 1)); return { y: d.getUTCFullYear(), m: d.getUTCMonth() }; });
  const nav = "grid h-8 w-8 place-items-center rounded-md border border-border hover:bg-muted";
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <div className="font-display text-lg font-semibold">{first.toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" })} <span className="ml-1 font-sans text-xs font-normal text-muted-foreground">by {label.toLowerCase()}</span></div>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Previous month" onClick={() => shift(-1)} className={nav}><ChevronLeft className="h-4 w-4" /></button>
          <button type="button" onClick={() => setCursor(start())} className="rounded-md border border-border px-2.5 py-1.5 text-xs hover:bg-muted">Today</button>
          <button type="button" aria-label="Next month" onClick={() => shift(1)} className={nav}><ChevronRight className="h-4 w-4" /></button>
        </div>
      </div>
      <div className="overflow-x-auto"><div className="grid min-w-[700px] grid-cols-7 gap-px overflow-hidden rounded-lg border border-border bg-border text-xs">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d} className="bg-card px-2 py-1.5 text-center font-medium text-muted-foreground">{d}</div>)}
        {days.map((d) => {
          const key = d.toISOString().slice(0, 10);
          return (
            <div key={key} className={cn("min-h-[92px] bg-card p-1.5", d.getUTCMonth() !== cursor.m && "opacity-40")}>
              <div className={cn("mb-1 text-[11px]", key === today ? "font-bold text-accent" : "text-muted-foreground")}>{d.getUTCDate()}</div>
              <div className="max-h-36 space-y-1 overflow-y-auto">
                {(byDay.get(key) ?? []).map((r) => <Link key={r.id} href={r.href} title={r.title} className="block truncate rounded bg-accent/15 px-1.5 py-0.5 text-[11px] font-medium text-accent hover:bg-accent/25">{r.title}</Link>)}
              </div>
            </div>
          );
        })}
      </div></div>
      {undated.length ? (
        <details className="mt-3 rounded-lg border border-border bg-card p-3 text-sm">
          <summary className="cursor-pointer text-muted-foreground">No date ({undated.length})</summary>
          <div className="mt-2 flex flex-wrap gap-1.5">{undated.map((r) => <Link key={r.id} href={r.href} className="rounded border border-border px-2 py-1 text-xs hover:border-accent/50">{r.title}</Link>)}</div>
        </details>
      ) : null}
    </div>
  );
}
