"use client";

// Settings → Yellow Bus: every tool and service CMI runs on, why we use it and
// how to log in. Only for the people on its list; the API checks every call.
import * as React from "react";
import {
  Archive, ArchiveRestore, CalendarDays, Columns3, Download, ExternalLink, KeyRound, LayoutGrid, List as ListIcon, Pencil, Plus, Search, ShieldCheck, Table as TableIcon, Trash2, Wrench, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/components/ui/confirm-action";
import { Select } from "@/components/ui/input";
import { CountPill, StatsToggle, useStatsVisible } from "@/components/ui/page-header-bits";
import { MobileSubNav, MobileSubNavSection } from "@/components/ui/mobile-sub-nav";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
import { downloadCsv, toCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";
import { arizonaDay, EXPORT_HEADERS, exportRows, filterItems, NO_FILTERS, sortItems, type Filters, type Show, type SortKey } from "@/lib/yellow-bus/list";
import { CATEGORIES, type YellowBusEvent, type YellowBusItem, type YellowBusMember } from "@/lib/yellow-bus/rules";
import { api } from "./item-card";
import { CalendarView, CardView, KanbanView, ListView, TableView, type ViewProps } from "./views";
import { DetailsPanel, ItemForm } from "./item-panel";

type View = "list" | "table" | "card" | "kanban" | "calendar";
const VIEWS: { key: View; label: string; icon: typeof ListIcon }[] = [
  { key: "list", label: "List", icon: ListIcon }, { key: "table", label: "Table", icon: TableIcon }, { key: "card", label: "Card", icon: LayoutGrid },
  { key: "kanban", label: "Kanban", icon: Columns3 }, { key: "calendar", label: "Calendar", icon: CalendarDays },
];
const VIEW_KEY = "cmi.yellowBus.view";
const YES_NO = [["all", "any"], ["yes", "yes"], ["no", "no"]] as const;

type People = { members: YellowBusMember[]; candidates: YellowBusMember[] };

const ACTIONS: Record<string, string> = {
  view_password: "showed the password for", copy_password: "copied the password for", view_notes: "showed the secure notes for", copy_notes: "copied the secure notes for",
  create: "added", update: "edited", change_password: "changed the password for", clear_password: "removed the password for",
  archive: "archived", restore: "restored", delete: "deleted", member_add: "gave access to", member_remove: "removed access for",
};

export function YellowBusPanel() {
  const [items, setItems] = React.useState<YellowBusItem[] | null>(null);
  const [keyReady, setKeyReady] = React.useState(true);
  const [people, setPeople] = React.useState<People | null>(null);
  const [events, setEvents] = React.useState<YellowBusEvent[] | null>(null);
  const [view, setViewState] = React.useState<View>("list");
  const [filters, setFilters] = React.useState<Filters>(NO_FILTERS);
  const [sort, setSort] = React.useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "name", dir: "asc" });
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [busy, setBusy] = React.useState(false);
  const { shown: showStats, toggle: toggleStats } = useStatsVisible("yellow-bus");
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<{ item: YellowBusItem | null } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const run = React.useCallback(async (fn: () => Promise<void>) => {
    setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); }
  }, []);

  const loadItems = React.useCallback(() => run(async () => {
    const r = await api<{ items: YellowBusItem[]; keyReady: boolean }>("/api/yellow-bus/items");
    setItems(r.items);
    setKeyReady(r.keyReady);
  }), [run]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once on open
    void loadItems();
    try { const v = window.localStorage.getItem(VIEW_KEY); if (VIEWS.some((x) => x.key === v)) setViewState(v as View); } catch { /* storage unavailable */ }
    void run(async () => setPeople(await api<People>("/api/yellow-bus/members")));
  }, [loadItems, run]);

  const loadEvents = () => run(async () => setEvents((await api<{ events: YellowBusEvent[] }>("/api/yellow-bus/audit")).events));

  function setView(v: View) {
    setViewState(v);
    try { window.localStorage.setItem(VIEW_KEY, v); } catch { /* storage unavailable */ }
  }
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));

  const archive = (i: YellowBusItem, archived: boolean) => run(async () => { await api(`/api/yellow-bus/items/${i.id}`, "PATCH", { archived }); await loadItems(); });

  async function remove(i: YellowBusItem) {
    if (!(await confirmAction({ title: `Delete ${i.name}?`, body: "Its login and notes are deleted for good. To keep them, archive it instead.", confirmLabel: "Delete", tone: "danger" }))) return;
    await run(async () => { await api(`/api/yellow-bus/items/${i.id}`, "DELETE"); setOpenId(null); await loadItems(); });
  }

  const move = (i: YellowBusItem, category: string) => run(async () => {
    setItems((list) => list?.map((x) => (x.id === i.id ? { ...x, category } : x)) ?? list);
    try { await api(`/api/yellow-bus/items/${i.id}`, "PATCH", { category }); } finally { await loadItems(); }
  });

  /** One action on every checked tool. Stops at the first problem and shows what's left checked. */
  async function bulk(action: "archive" | "restore" | "delete") {
    const list = picked;
    if (action === "delete" && !(await confirmAction({ title: `Delete ${list.length} tool${list.length === 1 ? "" : "s"}?`, body: "Their logins and notes are deleted for good. To keep them, archive them instead.", confirmLabel: "Delete", tone: "danger" }))) return;
    setBusy(true);
    await run(async () => {
      try {
        for (const i of list) {
          if (action === "delete") await api(`/api/yellow-bus/items/${i.id}`, "DELETE");
          else if (!!i.archived_at !== (action === "archive")) await api(`/api/yellow-bus/items/${i.id}`, "PATCH", { archived: action === "archive" });
          setSelected((s) => { const n = new Set(s); n.delete(i.id); return n; });
        }
      } finally { await loadItems(); }
    });
    setBusy(false);
  }

  async function removeMember(m: YellowBusMember) {
    if (!(await confirmAction({ title: `Remove ${m.name}?`, body: "They'll no longer see Yellow Bus. Passwords they've already seen should be changed.", confirmLabel: "Remove", tone: "danger" }))) return;
    await run(async () => setPeople(await api<People>(`/api/yellow-bus/members?id=${encodeURIComponent(m.id)}`, "DELETE")));
  }

  async function addMember(m: YellowBusMember) {
    if (!(await confirmAction({ title: `Give ${m.name} access?`, body: "They'll be able to see and change every login in Yellow Bus.", confirmLabel: "Give access" }))) return;
    await run(async () => setPeople(await api<People>("/api/yellow-bus/members", "POST", { id: m.id })));
  }

  const all = items ?? [];
  const categories = [...new Set([...CATEGORIES, ...all.map((i) => i.category)])];
  const shown = sortItems(filterItems(all, filters), sort.key, sort.dir);
  const picked = shown.filter((i) => selected.has(i.id));
  const active = all.filter((i) => !i.archived_at);
  const counts: Record<Show, number> = { active: active.length, archived: all.length - active.length, all: all.length };
  const filtering = [filters.q.trim(), filters.category !== "all", filters.password !== "all", filters.twoFactor !== "all", filters.mcp !== "all"].filter(Boolean).length;
  const tiles = [
    { label: "Tools", value: active.length, icon: Wrench }, { label: "With login page or IP", value: active.filter((i) => i.login_url || i.ip_address).length, icon: ExternalLink },
    { label: "Password saved", value: active.filter((i) => i.has_password).length, icon: KeyRound }, { label: "Using 2FA", value: active.filter((i) => i.two_factor).length, icon: ShieldCheck },
  ];
  const selectAll = (on: boolean) => setSelected(on ? new Set(shown.map((i) => i.id)) : new Set());
  const exportCsv = () => downloadCsv(`cmi-yellow-bus-${arizonaDay(new Date().toISOString())}.csv`, toCsv(EXPORT_HEADERS, exportRows(picked.length ? picked : shown)));
  const menu = (i: YellowBusItem) => (
    <RowActionsMenu label={`Actions for ${i.name}`} items={[
      { key: "edit", label: "Edit", icon: Pencil, run: () => setForm({ item: i }) },
      { key: "archive", label: i.archived_at ? "Restore" : "Archive", icon: i.archived_at ? ArchiveRestore : Archive, run: () => void archive(i, !i.archived_at) },
      { key: "delete", label: "Delete", icon: Trash2, danger: true, run: () => void remove(i) },
    ]} />
  );
  const viewProps: ViewProps = {
    items: shown, selected, menu, onOpen: setOpenId,
    onSelect: (id, on) => setSelected((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; }),
  };
  const viewButtons = (phone: boolean) => VIEWS.map((v) => (
    <button key={v.key} type="button" onClick={() => setView(v.key)} title={v.label} aria-pressed={view === v.key}
      className={cn(phone ? "flex min-w-0 flex-col items-center gap-1 px-1 py-2 text-[10px] font-medium" : "flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium", view === v.key ? "bg-accent/15 text-accent" : "text-muted-foreground hover:text-foreground")}>
      <v.icon className={phone ? "size-4" : "size-3.5"} /> <span className={phone ? "truncate" : "hidden lg:inline"}>{v.label}</span>
    </button>
  ));
  const searchBox = (
    <div className="relative w-full md:max-w-xs md:flex-1">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
      <input value={filters.q} onChange={(e) => set({ q: e.target.value })} placeholder="Search tools…" aria-label="Search tools" className="h-8 w-full rounded-md border border-border bg-background pl-8 pr-3 text-[16px] outline-none focus:border-accent md:text-sm" />
    </div>
  );
  const yesNo = (key: "password" | "twoFactor" | "mcp", label: string) => (
    <div className="w-40"><Select value={filters[key]} onChange={(e) => set({ [key]: e.target.value })} aria-label={label}>
      {YES_NO.map(([v, l]) => <option key={v} value={v}>{label}: {l}</option>)}
    </Select></div>
  );
  const filterSelects = (
    <>
      <div className="w-48"><Select value={filters.category} onChange={(e) => set({ category: e.target.value })} aria-label="Category">
        <option value="all">All categories</option>
        {categories.map((c) => <option key={c} value={c}>{c}</option>)}
      </Select></div>
      {yesNo("password", "Password")}
      {yesNo("twoFactor", "2FA")}
      {yesNo("mcp", "MCP")}
      {filtering ? <button type="button" onClick={() => setFilters((f) => ({ ...NO_FILTERS, show: f.show }))} className="text-xs text-accent hover:underline">Clear</button> : null}
    </>
  );
  const exportButton = <Button size="sm" variant="outline" onClick={exportCsv} disabled={!shown.length} title="Passwords and secure notes are never exported"><Download className="size-3.5" /> {picked.length ? `Export ${picked.length}` : "Export"}</Button>;
  const open = all.find((i) => i.id === openId) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex w-full items-start justify-between gap-3 md:w-auto">
          <div className="flex items-center gap-2.5"><h2 className="font-display text-2xl font-semibold tracking-tight">Yellow Bus</h2><CountPill count={shown.length} noun="tool" /></div>
          {/* Phones: views, search and filters in a bottom sheet. */}
          <MobileSubNav title="Yellow Bus views, search and filters" activeCount={filtering}>
            <MobileSubNavSection><div className="grid w-full grid-cols-5 overflow-hidden rounded-md border border-border">{viewButtons(true)}</div></MobileSubNavSection>
            <MobileSubNavSection>{searchBox}</MobileSubNavSection>
            <MobileSubNavSection>{filterSelects}</MobileSubNavSection>
            <MobileSubNavSection>{exportButton}</MobileSubNavSection>
          </MobileSubNav>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatsToggle shown={showStats} onToggle={toggleStats} />
          <div className="hidden overflow-hidden rounded-md border border-border md:flex">{viewButtons(false)}</div>
          <div className="hidden md:block">{exportButton}</div>
          <Button size="sm" variant="accent" onClick={() => setForm({ item: null })}><Plus className="size-3.5" /> Add tool</Button>
        </div>
      </div>

      <div className="rounded-lg border border-accent/40 bg-accent/10 px-4 py-3 text-sm">
        <p className="font-medium">If the person who set these up is unavailable, everything CMI runs on is listed here.</p>
        <p className="text-muted-foreground">Passwords are encrypted, and only the people on the Access list can see them. Every time one is shown or copied, it&apos;s logged.</p>
      </div>

      {!keyReady ? (
        <p className="rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          Passwords and secure notes are off until <code>YELLOW_BUS_KEY</code> is set in Coolify (runtime only), then the app is redeployed. Generate it with <code>openssl rand -base64 32</code> and keep a copy in a password manager. If the key is lost, saved passwords can&apos;t be recovered.
        </p>
      ) : null}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}

      {showStats ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tiles.map((t) => (
            <div key={t.label} className="rounded-lg border border-border bg-card px-4 py-3">
              <div className="flex items-center justify-between text-[10px] uppercase tracking-wide text-muted-foreground">{t.label}<t.icon className="size-4" /></div>
              <div className="mt-1 text-xl font-semibold">{t.value}</div>
              {t.label === "Tools" ? <div className="text-xs text-muted-foreground">{counts.archived} archived</div> : null}
            </div>
          ))}
        </div>
      ) : null}

      <div className="hidden flex-wrap items-center gap-2 md:flex">{searchBox}{filterSelects}</div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {(["active", "archived", "all"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={filters.show === k} onClick={() => set({ show: k })}
              className={cn("rounded-full border px-3 py-1 text-sm capitalize", filters.show === k ? "border-accent bg-accent text-accent-foreground" : "border-border text-muted-foreground hover:text-foreground")}>{k} {counts[k]}</button>
          ))}
        </div>
        {view !== "calendar" && shown.length ? (
          <div className="flex min-h-8 flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <label className="flex items-center gap-2"><input type="checkbox" checked={picked.length === shown.length} onChange={(e) => selectAll(e.target.checked)} /> Select all {shown.length}</label>
            {picked.length ? (
              <>
                <span>{picked.length} selected</span>
                {picked.some((i) => !i.archived_at) ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void bulk("archive")}><Archive className="size-3.5" /> Archive</Button> : null}
                {picked.some((i) => i.archived_at) ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void bulk("restore")}><ArchiveRestore className="size-3.5" /> Restore</Button> : null}
                <Button size="sm" variant="outline" className="text-destructive" disabled={busy} onClick={() => void bulk("delete")}><Trash2 className="size-3.5" /> Delete</Button>
              </>
            ) : null}
          </div>
        ) : null}

        {items === null ? <p className="text-sm text-muted-foreground">{error ? "" : "Loading…"}</p>
          : !shown.length ? <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No tools match.</p>
          : view === "table" ? <TableView {...viewProps} sort={sort} onSelectAll={selectAll} onSort={(key) => setSort((x) => ({ key, dir: x.key === key && x.dir === "asc" ? "desc" : "asc" }))} />
          : view === "card" ? <CardView {...viewProps} />
          : view === "kanban" ? <KanbanView {...viewProps} categories={categories} onMove={(i, c) => void move(i, c)} />
          : view === "calendar" ? <CalendarView items={shown} onOpen={setOpenId} />
          : <ListView {...viewProps} />}
      </div>

      <section className="max-w-2xl space-y-2 border-t border-border pt-6">
        <h3 className="text-sm font-semibold">Access</h3>
        <p className="text-sm text-muted-foreground">Only these Super Admins can see this tab.</p>
        <ul className="divide-y divide-border rounded-md border border-border">
          {(people?.members ?? []).map((m) => (
            <li key={m.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1"><span className="block font-medium">{m.name}</span><span className="block truncate text-xs text-muted-foreground">{m.email}</span></span>
              <button type="button" disabled={(people?.members.length ?? 0) < 2} onClick={() => void removeMember(m)} aria-label={`Remove ${m.name}`} title="Remove"
                className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30"><X className="size-4" /></button>
            </li>
          ))}
        </ul>
        {people?.candidates.length ? (
          <div className="flex flex-wrap gap-2">{people.candidates.map((m) => <Button key={m.id} variant="outline" size="sm" onClick={() => void addMember(m)}><Plus className="size-3.5" /> {m.name}</Button>)}</div>
        ) : null}
      </section>

      <section className="max-w-2xl space-y-2 border-t border-border pt-6">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Activity</h3>
          <Button variant="outline" size="sm" onClick={() => void loadEvents()}>{events ? "Refresh" : "Show activity"}</Button>
        </div>
        {events ? (
          <ul className="max-h-96 divide-y divide-border overflow-y-auto rounded-md border border-border">
            {events.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span><strong className="font-medium">{e.staff_name ?? "Someone"}</strong> {ACTIONS[e.action] ?? e.action} {e.item_name ?? ""}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{new Date(e.at).toLocaleString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
              </li>
            ))}
            {!events.length ? <li className="px-3 py-3 text-sm text-muted-foreground">Nothing yet.</li> : null}
          </ul>
        ) : null}
      </section>

      {form ? (
        <ItemForm key={form.item?.id ?? "new"} item={form.item} categories={categories} keyReady={keyReady} onClose={() => setForm(null)}
          onSaved={() => { setForm(null); void loadItems(); }} />
      ) : open ? (
        <DetailsPanel key={open.id} item={open} onClose={() => setOpenId(null)} onEdit={() => { setOpenId(null); setForm({ item: open }); }}
          onArchive={() => { setOpenId(null); void archive(open, !open.archived_at); }} onDelete={() => void remove(open)} />
      ) : null}
    </div>
  );
}
