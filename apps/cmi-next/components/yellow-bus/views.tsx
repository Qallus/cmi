"use client";

// The five Yellow Bus views: List, Table, Card, Kanban (by category) and
// Calendar (by renewal date). Clicking a tool opens its slide-out.
import * as React from "react";
import {
  ArrowDown, ArrowUp, Bot, ChevronLeft, ChevronRight, CreditCard, Database, KeyRound, MessageSquare, Palette, Search, Server, ShieldCheck, Wrench, type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { arizonaDay, host, type SortKey } from "@/lib/yellow-bus/list";
import type { YellowBusItem } from "@/lib/yellow-bus/rules";

const ICONS: Record<string, LucideIcon> = {
  "Hosting and code": Server, "Data and files": Database, Messaging: MessageSquare, Google: Search, Design: Palette, "AI and automation": Bot, Finance: CreditCard,
};
export function CategoryIcon({ category }: { category: string }) {
  const Icon = ICONS[category] ?? Wrench;
  return <span className="grid size-9 shrink-0 place-items-center rounded-md border border-border bg-background text-accent"><Icon className="size-4" /></span>;
}

export type ViewProps = {
  items: YellowBusItem[];
  selected: Set<string>;
  onSelect: (id: string, on: boolean) => void;
  onOpen: (id: string) => void;
  menu: (i: YellowBusItem) => React.ReactNode;
};

export const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", year: "numeric" });

/** A plain date (YYYY-MM-DD), without a time zone shifting it. */
export const plainDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });

/** The renewal date, red once it has passed. */
export function Renews({ date }: { date: string | null }) {
  if (!date) return <>—</>;
  const past = date < arizonaDay(new Date().toISOString());
  return <span className={past ? "text-destructive" : undefined}>{plainDate(date)}{past ? " (passed)" : ""}</span>;
}

function Check({ i, selected, onSelect }: Pick<ViewProps, "selected" | "onSelect"> & { i: YellowBusItem }) {
  return <input type="checkbox" aria-label={`Select ${i.name}`} checked={selected.has(i.id)} onClick={(e) => e.stopPropagation()} onChange={(e) => onSelect(i.id, e.target.checked)} />;
}
const subtitle = (i: YellowBusItem) => [i.category, i.username].filter(Boolean).join(" · ");

/** The name is the keyboard way in; the rest of the row is clickable too. */
function Name({ i, onOpen }: { i: YellowBusItem; onOpen: (id: string) => void }) {
  return (
    <button type="button" aria-haspopup="dialog" onClick={(e) => { e.stopPropagation(); onOpen(i.id); }} className="text-left font-medium hover:text-accent">
      {i.name}
    </button>
  );
}
function Marks({ i }: { i: YellowBusItem }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-muted-foreground">
      {i.has_password ? <span title="Password saved"><KeyRound className="size-3.5" aria-label="Password saved" /></span> : null}
      {i.two_factor ? <span title={`2FA: ${i.two_factor}`}><ShieldCheck className="size-3.5" aria-label="Uses 2FA" /></span> : null}
    </span>
  );
}
const stop = (e: React.MouseEvent) => e.stopPropagation();

export function ListView({ items, onOpen, menu, ...sel }: ViewProps) {
  return (
    <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
      {items.map((i) => (
        <div key={i.id} onClick={() => onOpen(i.id)} className={cn("flex cursor-pointer items-center gap-3 px-4 py-3 transition hover:bg-muted/40", sel.selected.has(i.id) && "bg-accent/5", i.archived_at && "opacity-60")}>
          <Check i={i} {...sel} />
          <CategoryIcon category={i.category} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-sm"><Name i={i} onOpen={onOpen} />{i.archived_at ? <Badge>Archived</Badge> : null}</div>
            <div className="truncate text-xs text-muted-foreground">{subtitle(i)}</div>
          </div>
          <Marks i={i} />
          <span className="hidden max-w-56 truncate text-xs text-muted-foreground sm:block">{host(i.login_url)}</span>
          <span onClick={stop}>{menu(i)}</span>
        </div>
      ))}
    </div>
  );
}

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "name", label: "Tool" }, { key: "category", label: "Category" }, { key: "username", label: "Username" }, { key: "login", label: "Login page" },
  { key: "password", label: "Password" }, { key: "two_factor", label: "2FA" }, { key: "renews", label: "Renews" }, { key: "updated", label: "Updated" },
];

export function TableView({ items, onOpen, menu, sort, onSort, onSelectAll, ...sel }: ViewProps & {
  sort: { key: SortKey; dir: "asc" | "desc" }; onSort: (key: SortKey) => void; onSelectAll: (on: boolean) => void;
}) {
  return (
    <div className="relative overflow-x-auto rounded-lg border border-border bg-card">
      <table className="w-full min-w-[1060px] text-sm">
        <thead><tr className="border-b border-border text-left">
          <th className="w-10 px-4 py-3"><input type="checkbox" aria-label="Select all" checked={items.length > 0 && items.every((i) => sel.selected.has(i.id))} onChange={(e) => onSelectAll(e.target.checked)} /></th>
          {COLUMNS.map((c) => {
            const on = sort.key === c.key;
            return (
              <th key={c.key} aria-sort={on ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className="px-4 py-3">
                <button type="button" onClick={() => onSort(c.key)} className={cn("inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.1em] hover:text-foreground", on ? "text-accent" : "text-muted-foreground")}>
                  {c.label}{on ? (sort.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />) : null}
                </button>
              </th>
            );
          })}
          <th className="w-10 px-4 py-3"><span className="sr-only">Actions</span></th>
        </tr></thead>
        <tbody className="divide-y divide-border">
          {items.map((i) => (
            <tr key={i.id} onClick={() => onOpen(i.id)} className={cn("cursor-pointer hover:bg-muted/40", i.archived_at && "opacity-60")}>
              <td className="px-4 py-3"><Check i={i} {...sel} /></td>
              <td className="px-4 py-3"><Name i={i} onOpen={onOpen} /> {i.archived_at ? <Badge>Archived</Badge> : null}</td>
              <td className="px-4 py-3 text-muted-foreground">{i.category}</td>
              <td className="px-4 py-3 text-muted-foreground">{i.username ?? "—"}</td>
              <td className="px-4 py-3 text-muted-foreground">{host(i.login_url) || "—"}</td>
              <td className="px-4 py-3 text-muted-foreground">{i.has_password ? "Saved" : "—"}</td>
              <td className="px-4 py-3 text-muted-foreground">{i.two_factor ?? "—"}</td>
              <td className="whitespace-nowrap px-4 py-3 text-muted-foreground"><Renews date={i.renews_on} /></td>
              <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{shortDate(i.updated_at)}</td>
              <td className="px-4 py-3" onClick={stop}>{menu(i)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CardView({ items, onOpen, menu, ...sel }: ViewProps) {
  const line = "flex items-center justify-between gap-3";
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {items.map((i) => (
        <div key={i.id} onClick={() => onOpen(i.id)} className={cn("cursor-pointer rounded-xl border bg-card p-4 transition hover:border-accent/50", sel.selected.has(i.id) ? "border-accent" : "border-border", i.archived_at && "opacity-60")}>
          <div className="flex items-start gap-2.5">
            <span className="pt-2.5"><Check i={i} {...sel} /></span>
            <CategoryIcon category={i.category} />
            <div className="min-w-0 flex-1">
              <div className="text-sm"><Name i={i} onOpen={onOpen} /> {i.archived_at ? <Badge>Archived</Badge> : null}</div>
              <div className="truncate text-xs text-muted-foreground">{i.tagline ?? i.category}</div>
            </div>
            <span onClick={stop}>{menu(i)}</span>
          </div>
          <dl className="mt-3 space-y-1 border-t border-border pt-3 text-xs">
            <div className={line}><dt className="text-muted-foreground">Category</dt><dd className="truncate">{i.category}</dd></div>
            <div className={line}><dt className="text-muted-foreground">Username</dt><dd className="truncate">{i.username ?? "—"}</dd></div>
            <div className={line}><dt className="text-muted-foreground">Login page</dt><dd className="truncate">{host(i.login_url) || "—"}</dd></div>
            <div className={line}><dt className="text-muted-foreground">Password</dt><dd>{i.has_password ? "Saved" : "—"}</dd></div>
            <div className={line}><dt className="text-muted-foreground">2FA</dt><dd className="truncate">{i.two_factor ?? "—"}</dd></div>
            <div className={line}><dt className="text-muted-foreground">Renews</dt><dd><Renews date={i.renews_on} /></dd></div>
          </dl>
        </div>
      ))}
    </div>
  );
}

export function KanbanView({ items, categories, onOpen, menu, onMove, ...sel }: ViewProps & { categories: string[]; onMove: (i: YellowBusItem, category: string) => void }) {
  const [drag, setDrag] = React.useState<string | null>(null);
  const [over, setOver] = React.useState<string | null>(null);
  return (
    <div className="flex gap-3 overflow-x-auto pb-2">
      {categories.map((c) => {
        const list = items.filter((i) => i.category === c);
        return (
          <section key={c} aria-label={c}
            onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(c); } }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((o) => (o === c ? null : o)); }}
            onDrop={() => { const i = items.find((x) => x.id === drag); if (i && i.category !== c) onMove(i, c); setDrag(null); setOver(null); }}
            className={cn("flex w-72 shrink-0 flex-col rounded-lg border bg-card/50", over === c ? "border-accent ring-2 ring-accent/30" : "border-border")}>
            <div className="flex items-center justify-between border-b border-border px-3 py-2 text-sm font-medium">{c}<span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">{list.length}</span></div>
            <div className="max-h-[65vh] min-h-24 flex-1 space-y-2 overflow-y-auto p-2">
              {list.map((i) => (
                <div key={i.id} draggable onDragStart={() => setDrag(i.id)} onDragEnd={() => { setDrag(null); setOver(null); }} onClick={() => onOpen(i.id)}
                  className={cn("cursor-grab rounded-md border bg-background p-2.5 hover:border-accent/50", sel.selected.has(i.id) ? "border-accent" : "border-border", drag === i.id && "opacity-50", i.archived_at && "opacity-60")}>
                  <div className="flex items-center gap-2 text-sm"><Check i={i} {...sel} /><span className="min-w-0 flex-1"><Name i={i} onOpen={onOpen} /></span><span onClick={stop}>{menu(i)}</span></div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground"><span className="truncate">{host(i.login_url) || i.tagline || "—"}</span><Marks i={i} /></div>
                </div>
              ))}
              {list.length === 0 ? <div className="px-2 py-6 text-center text-xs text-muted-foreground">Drop here</div> : null}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function CalendarView({ items, onOpen }: Pick<ViewProps, "items" | "onOpen">) {
  const today = arizonaDay(new Date().toISOString());
  const [cursor, setCursor] = React.useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 }));
  const byDay = new Map<string, YellowBusItem[]>();
  for (const i of items) { const d = i.renews_on; if (d) byDay.set(d, [...(byDay.get(d) ?? []), i]); }
  const undated = items.filter((i) => !i.renews_on);
  const first = new Date(Date.UTC(cursor.y, cursor.m, 1));
  const days = Array.from({ length: 42 }, (_, n) => new Date(Date.UTC(cursor.y, cursor.m, 1 - first.getUTCDay() + n)));
  const shift = (n: number) => setCursor((c) => { const d = new Date(Date.UTC(c.y, c.m + n, 1)); return { y: d.getUTCFullYear(), m: d.getUTCMonth() }; });
  const nav = "grid size-8 place-items-center rounded-md border border-border text-muted-foreground hover:text-foreground";
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="text-sm font-semibold">{first.toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" })} <span className="ml-2 text-xs font-normal text-muted-foreground">by renewal date</span></div>
        <div className="flex items-center gap-1">
          <button type="button" className={nav} aria-label="Previous month" onClick={() => shift(-1)}><ChevronLeft className="size-4" /></button>
          <button type="button" className="h-8 rounded-md border border-border px-2 text-xs text-muted-foreground hover:text-foreground" onClick={() => setCursor({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 })}>Today</button>
          <button type="button" className={nav} aria-label="Next month" onClick={() => shift(1)}><ChevronRight className="size-4" /></button>
        </div>
      </div>
      <div className="overflow-x-auto"><div className="grid min-w-[700px] grid-cols-7 gap-px overflow-hidden rounded-lg border border-border bg-border text-[11px]">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d} className="bg-card py-2 text-center font-medium text-muted-foreground">{d}</div>)}
        {days.map((d) => {
          const key = d.toISOString().slice(0, 10);
          const list = byDay.get(key) ?? [];
          return (
            <div key={key} className={cn("min-h-24 bg-background p-1.5", d.getUTCMonth() !== cursor.m && "opacity-40")}>
              <div className={cn("mb-1", key === today ? "font-bold text-accent" : "text-muted-foreground")}>{d.getUTCDate()}</div>
              {/* Every tool stays reachable, however many share a day. */}
              <div className="max-h-36 space-y-1 overflow-y-auto">
                {list.map((i) => <button key={i.id} type="button" aria-haspopup="dialog" onClick={() => onOpen(i.id)} className="block w-full truncate rounded bg-accent/15 px-1 py-0.5 text-left text-accent hover:bg-accent/25">{i.name}</button>)}
              </div>
            </div>
          );
        })}
      </div></div>
      {undated.length ? (
        <details className="mt-3 rounded-lg border border-border bg-card p-3 text-sm">
          <summary className="cursor-pointer text-muted-foreground">No renewal date ({undated.length})</summary>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {undated.map((i) => <button key={i.id} type="button" aria-haspopup="dialog" onClick={() => onOpen(i.id)} className="rounded border border-border px-2 py-1 text-xs hover:border-accent/50">{i.name}</button>)}
          </div>
        </details>
      ) : null}
    </div>
  );
}
