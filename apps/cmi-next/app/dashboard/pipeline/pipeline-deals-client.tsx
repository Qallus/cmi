"use client";

import { PinnedStrip } from "@/components/handoff/pins";
import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Plus, Search, UserPlus, X, Loader2, Phone, MessageSquare, Mail, StickyNote,
  Mic, Sparkles, Package, CalendarClock, Users2, MapPin, ScanLine, CheckCircle2,
  Circle, ArrowRight, Clock, TrendingUp, Trophy, CalendarDays, ListChecks,
  List as ListIcon, Table2, Columns3, Map as MapIcon, ChevronLeft, ChevronRight,
  ChevronUp, ChevronDown, GripVertical, ArrowUp, ArrowDown, ArrowUpDown, Maximize2, SlidersHorizontal,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { PipelineTabs } from "@/components/jobs/hold-pages";
import { DEAL_STAGE_META, DEAL_STAGES, LOST_REASONS, DEAL_SOURCES } from "@/lib/deals/stages";
import type { Deal, DealStage, Activity, ActivityType, DealTask, DealStageHistoryRow } from "@/lib/deals/types";
import { AddressAutocomplete } from "@/components/ui/address-autocomplete";
import { DealActions, ShareDialog } from "./deal-actions";
import { BulkBar } from "./bulk-bar";
import type { CellEdit } from "./editable-cells";
import { SheetInput, SheetSelect } from "./sheet-cells";
import { ResizeHandle, useColumnWidths, useElementWidth } from "./column-resize";
import { PIPELINE_ORDER_KEY } from "@/lib/deals/order";
import { DuplicateWarning, useDuplicateCheck } from "@/components/contacts/duplicate-warning";
import { ViewOptions, ViewSwitcher, useColumnPrefs, type ColumnDef } from "@/components/ui/view-options";
import { formatDealValue, formatDealRange, dealValueMid, rangeError } from "@/lib/deals/value";
import { CountPill, StatsToggle, TitleRow, useStatsVisible } from "@/components/ui/page-header-bits";

export type OwnerOption = { id: string; name: string };
export type SourceRow = { id: string; label: string; sub: string };

type ViewMode = "list" | "table" | "kanban" | "calendar" | "map";

// Optional columns (View options), per view, remembered per person.
type ListCol = "stage" | "value" | "owner" | "activity" | "next_action" | "job_type" | "close" | "probability" | "source";
const LIST_COLUMNS: ColumnDef<ListCol>[] = [
  { key: "stage", label: "Stage", default: true }, { key: "value", label: "Value", default: true },
  { key: "owner", label: "Owner", default: true }, { key: "activity", label: "Last activity", default: true },
  { key: "next_action", label: "Next action", default: true }, { key: "job_type", label: "Job type", default: false },
  { key: "close", label: "Expected close", default: false }, { key: "probability", label: "Probability", default: false },
  { key: "source", label: "Source", default: false },
];
type TableCol = "stage" | "owner" | "job_type" | "value" | "value_low" | "value_high" | "probability" | "close" | "source" | "next_action" | "due";
const TABLE_COLUMNS: ColumnDef<TableCol>[] = [
  { key: "stage", label: "Stage", default: true }, { key: "owner", label: "Owner", default: true },
  { key: "job_type", label: "Job type", default: true }, { key: "value", label: "Value", default: true },
  { key: "value_low", label: "Estimated low", default: true }, { key: "value_high", label: "Estimated high", default: true },
  { key: "probability", label: "Probability", default: true }, { key: "close", label: "Expected close", default: true },
  { key: "source", label: "Source", default: true }, { key: "next_action", label: "Next action", default: true },
  { key: "due", label: "Next action due", default: true },
];

/** Deal titles carry the job number ("25_026_Harris Residence"); the name is what follows it. */
export function dealName(d: Pick<Deal, "title" | "job_number">): string {
  const title = (d.title ?? "").trim();
  if (!d.job_number || !title.startsWith(d.job_number)) return title;
  return title.slice(d.job_number.length).replace(/^[\s_\-–—:]+/, "").trim() || title;
}
const VIEWS: { key: ViewMode; label: string; icon: typeof ListIcon }[] = [
  { key: "list", label: "List", icon: ListIcon },
  { key: "table", label: "Table", icon: Table2 },
  { key: "kanban", label: "Kanban", icon: Columns3 },
  { key: "calendar", label: "Calendar", icon: CalendarDays },
  { key: "map", label: "Map", icon: MapIcon },
];
const JOB_TYPES = ["Whole Home Remodel", "Kitchen", "Bathroom Remodel", "ADU/Casita", "Addition", "New Build", "Tenant Improvement", "Warranty", "Service Work", "Other"];

const TONE_CLASS: Record<string, string> = {
  // Early stages: on-brand green chip (was blue) — matches the Pipeline Value accent.
  info: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  accent: "bg-accent/15 text-accent",
  warning: "bg-amber-500/15 text-amber-600 dark:text-amber-300",
  success: "bg-emerald-600/18 text-emerald-700 dark:text-emerald-300",
  danger: "bg-destructive/15 text-destructive",
  muted: "bg-muted text-muted-foreground",
};

const ACTIVITY_ICON: Record<ActivityType, typeof Phone> = {
  call: Phone, sms: MessageSquare, email: Mail, note: StickyNote, voice_note: Mic,
  ai_agent: Sparkles, selection: Package, appointment: CalendarClock, meeting: Users2,
  site_visit: MapPin, scan_3d: ScanLine,
};
const ACTIVITY_LABEL: Record<ActivityType, string> = {
  call: "Call", sms: "SMS", email: "Email", note: "Note", voice_note: "Voice note",
  ai_agent: "AI agent", selection: "Selection", appointment: "Appointment",
  meeting: "Meeting", site_visit: "Site visit", scan_3d: "3D scan",
};

const money = (n: number | null | undefined) =>
  n == null ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
/** The estimated amount, else the low–high range. */
const dealMoney = (d: Pick<Deal, "estimated_value" | "estimated_low_value" | "estimated_high_value">) => formatDealValue(d, (n) => money(n)) ?? "—";

function daysSince(iso: string | null | undefined): number | null {
  if (!iso) return null;
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
}
function fmtDate(iso: string | null | undefined) {
  return iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—";
}
function fmtWhen(iso: string | null | undefined) {
  return iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
}

type SortKey = "manual" | "job_number" | "title" | "stage" | "value" | "owner" | "close" | "activity";
const SORT_OPTIONS: [SortKey, string][] = [
  // Manual is what dragging a row switches you into; it is listed so you can
  // get back to a hand-placed order after sorting by something else.
  ["manual", "Manual"],
  ["job_number", "Job #"],
  ["title", "Name"],
  ["stage", "Stage"],
  ["value", "Value"],
  ["owner", "Owner"],
  ["close", "Close date"],
  ["activity", "Last activity"],
];

function StageBadge({ stage }: { stage: DealStage }) {
  const m = DEAL_STAGE_META[stage];
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium", TONE_CLASS[m.tone])}>{m.label}</span>;
}

export function PipelineDealsClient({
  initialDeals, owners, contacts, quotes, submissions, openTasks = 0, canWrite, isSuperAdmin = false, holdOn = false,
}: {
  initialDeals: Deal[]; owners: OwnerOption[]; contacts: SourceRow[]; quotes: SourceRow[]; submissions: SourceRow[]; openTasks?: number; canWrite: boolean; isSuperAdmin?: boolean;
  /** job_lifecycle on: the On Hold page and Put on hold. */
  holdOn?: boolean;
}) {
  const router = useRouter();
  const [deals, setDeals] = React.useState<Deal[]>(initialDeals);
  const [view, setView] = React.useState<ViewMode>("list");
  const [query, setQuery] = React.useState("");
  const [ownerFilter, setOwnerFilter] = React.useState("all");
  const [stageFilter, setStageFilter] = React.useState<DealStage | "all">("all");
  const [jobTypeFilter, setJobTypeFilter] = React.useState("all");
  const [sort, setSort] = React.useState<SortKey>("job_number");
  const [sortDir, setSortDir] = React.useState<SortDir>("asc");
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [bulkShare, setBulkShare] = React.useState<"email" | "sms" | "dm" | null>(null);
  const [dateFrom, setDateFrom] = React.useState("");
  const [dateTo, setDateTo] = React.useState("");
  const [showCreate, setShowCreate] = React.useState(false);
  const [showAdd, setShowAdd] = React.useState(false);
  const [showArchived, setShowArchived] = React.useState(false);
  const listCols = useColumnPrefs("cmi.pipeline.list-columns", LIST_COLUMNS);
  const tableCols = useColumnPrefs("cmi.pipeline.table-columns", TABLE_COLUMNS);
  // Stat cards can be hidden to give the list more room (remembered; collapsed on phones).
  const { shown: showStats, toggle: toggleStats } = useStatsVisible("pipeline");

  const ownerName = React.useCallback((id: string | null) => owners.find((o) => o.id === id)?.name ?? "Unassigned", [owners]);

  const refresh = React.useCallback(async () => {
    const res = await fetch(showArchived ? "/api/deals?archived=1" : "/api/deals");
    if (res.ok) setDeals(await res.json());
  }, [showArchived]);

  // Archived deals aren't in the page's initial payload, so flipping the
  // toggle has to go back to the server.
  const firstLoad = React.useRef(true);
  React.useEffect(() => {
    if (firstLoad.current) { firstLoad.current = false; return; }
    void refresh();
  }, [refresh]);

  // One action set, rendered the same way by every view.
  const renderActions = React.useCallback((d: Deal) => (
    <DealActions
      row={d} variant="menu" canWrite={canWrite} isSuperAdmin={isSuperAdmin} canHold={holdOn}
      onChanged={() => void refresh()} onOpen={(id) => router.push(`/dashboard/pipeline/${id}`)}
    />
  ), [canWrite, isSuperAdmin, holdOn, refresh, router]);



  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return deals.filter((d) => {
      // Closed Won deals have moved on to Pre-Con and leave the Pipeline.
      if (d.stage === "closed_won") return false;
      // Held deals are on the On Hold page.
      if (d.stage === "on_hold") return false;
      if (ownerFilter !== "all" && d.owner_id !== ownerFilter) return false;
      if (stageFilter !== "all" && d.stage !== stageFilter) return false;
      if (jobTypeFilter !== "all" && (d.job_type ?? "") !== jobTypeFilter) return false;
      if (dateFrom && (!d.expected_close_date || d.expected_close_date < dateFrom)) return false;
      if (dateTo && (!d.expected_close_date || d.expected_close_date > dateTo)) return false;
      if (!q) return true;
      return [d.title, d.job_number, d.next_action, d.source, d.referral_source, d.job_type].some((v) => (v ?? "").toLowerCase().includes(q));
    });
  }, [deals, query, ownerFilter, stageFilter, jobTypeFilter, dateFrom, dateTo]);

  // Deals arrive newest-activity-first; job numbers then look scrambled, so
  // the list is explicitly sorted (job number first, naturally: CM-2026-9 <
  // CM-2026-10). Deals without a number sort last.
  const ordered = React.useMemo(() => {
    const txt = (v: string | null | undefined) => (v ?? "").toLowerCase();
    const natural = (a: string | null | undefined, b: string | null | undefined) => {
      if (!a && !b) return 0;
      if (!a) return 1;
      if (!b) return -1;
      return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
    };
    const byDateDesc = (a: string | null | undefined, b: string | null | undefined) =>
      (b ? new Date(b).getTime() : 0) - (a ? new Date(a).getTime() : 0);
    const flip = sortDir === "desc" ? -1 : 1;
    // Each case returns its own natural order; one flip at the end serves
    // the arrow, so no comparator has to know about direction.
    return [...filtered].sort((a, b) => flip * (() => {
      switch (sort) {
        // Hand-placed deals lead in their chosen order; anything never
        // dragged falls in behind by job number.
        case "manual": {
          const ao = a.sort_order, bo = b.sort_order;
          if (ao !== null && bo !== null && ao !== bo) return ao - bo;
          if (ao !== null && bo === null) return -1;
          if (ao === null && bo !== null) return 1;
          return natural(a.job_number, b.job_number);
        }
        case "job_number": return natural(a.job_number, b.job_number) || txt(a.title).localeCompare(txt(b.title));
        case "title": return txt(dealName(a)).localeCompare(txt(dealName(b))) || natural(a.job_number, b.job_number);
        case "stage": return DEAL_STAGES.indexOf(a.stage) - DEAL_STAGES.indexOf(b.stage) || natural(a.job_number, b.job_number);
        case "value": return (dealValueMid(b) ?? 0) - (dealValueMid(a) ?? 0);
        // By name, not id, so the order matches what the column shows.
        case "owner": return txt(ownerName(a.owner_id)).localeCompare(txt(ownerName(b.owner_id))) || natural(a.job_number, b.job_number);
        case "close": return natural(a.expected_close_date, b.expected_close_date);
        default: return byDateDesc(a.last_activity_at ?? a.created_at, b.last_activity_at ?? b.created_at);
      }
    })());
  }, [filtered, sort, sortDir, ownerName]);

  const orderedIds = React.useMemo(() => ordered.map((d) => d.id), [ordered]);

  // First click sorts by that column in its natural direction; clicking the
  // same one again reverses it.
  // Not nested inside a setSort updater: updater functions must be pure, so a
  // setState called from inside one does not reliably run.
  const sortByColumn = React.useCallback((key: SortKey) => {
    if (sort === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
      return;
    }
    setSort(key);
    setSortDir("asc");
  }, [sort]);

  const sortState: SortState = { key: sort, dir: sortDir, onSort: sortByColumn };

  // Hand the deal page the exact order on screen, so its previous/next
  // arrows walk the same deals with the same sort and filters applied.
  const openDeal = React.useCallback((id: string) => {
    try {
      window.sessionStorage.setItem(PIPELINE_ORDER_KEY, JSON.stringify(orderedIds));
    } catch { /* private window */ }
    router.push(`/dashboard/pipeline/${id}`);
  }, [router, orderedIds]);

  /**
   * Persist a hand-placed order.
   *
   * Every visible row is renumbered, not just the moved one, which keeps the
   * sequence dense so repeated drags cannot drift into collisions. The sort
   * switches to Manual because a drag under any other sort would be undone by
   * the next re-sort, and appearing to do nothing is worse than changing the
   * sort the user has plainly just asked for.
   */
  const persistOrder = React.useCallback(async (ids: string[]) => {
    setSort("manual");
    const position = new Map(ids.map((id, i) => [id, i]));
    setDeals((list) => list.map((d) => (position.has(d.id) ? { ...d, sort_order: position.get(d.id)! } : d)));
    const res = await fetch("/api/deals/reorder", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: ids.map((id, i) => ({ id, sort_order: i })) }),
    });
    if (!res.ok) await refresh();
  }, [refresh]);

  const moveDeal = React.useCallback((id: string, dir: -1 | 1) => {
    const ids = orderedIds;
    const from = ids.indexOf(id);
    const to = from + dir;
    if (from === -1 || to < 0 || to >= ids.length) return;
    const next = [...ids];
    [next[from], next[to]] = [next[to], next[from]];
    void persistOrder(next);
  }, [persistOrder, orderedIds]);

  const dropDeal = React.useCallback((dragId: string, targetId: string) => {
    if (dragId === targetId) return;
    const ids = [...orderedIds];
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(targetId);
    if (from === -1 || to === -1) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    void persistOrder(ids);
  }, [persistOrder, orderedIds]);

  const reorder: Reorder | null = canWrite
    ? { onMove: moveDeal, onDrop: dropDeal, count: ordered.length }
    : null;

  // Selecting is read-only, so everyone may do it; the bulk bar is what
  // checks whether you can actually act on the selection.
  const toggleOne = React.useCallback((id: string) => {
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);
  const toggleAll = React.useCallback(() => {
    setSelected((cur) => (cur.size === orderedIds.length ? new Set() : new Set(orderedIds)));
  }, [orderedIds]);
  // Filtering away a selected deal should not leave it silently selected.
  const visibleSelected = React.useMemo(
    () => orderedIds.filter((id) => selected.has(id)),
    [orderedIds, selected],
  );
  /**
   * Save one field, optimistically.
   *
   * The row updates immediately and rolls back on failure, because a list
   * that lags behind every keystroke is worse than one that occasionally
   * has to undo. Returns an error string, or null when it worked.
   */
  const patchDeal = React.useCallback(async (id: string, patch: Partial<Deal>): Promise<string | null> => {
    const before = deals.find((d) => d.id === id);
    setDeals((list) => list.map((d) => (d.id === id ? { ...d, ...patch } : d)));
    const res = await fetch(`/api/deals/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) return null;
    if (before) setDeals((list) => list.map((d) => (d.id === id ? before : d)));
    const json = await res.json().catch(() => ({}));
    return json.error ?? "Could not save.";
  }, [deals]);

  /**
   * Stage goes through its own route so history is recorded and Closed Won
   * runs the Pre-Con handoff. It can legitimately refuse when required
   * fields are missing, and that refusal names them.
   */
  const setDealStage = React.useCallback(async (id: string, to: DealStage): Promise<string | null> => {
    const res = await fetch(`/api/deals/${id}/stage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) { await refresh(); return null; }
    const missing = Array.isArray(json.missing) && json.missing.length
      ? ` Missing: ${json.missing.join(", ")}.`
      : "";
    return `${json.error ?? "Could not change stage."}${missing}`;
  }, [refresh]);

  /**
   * Number and name go through their own route, which keeps the title's
   * leading number in step, refuses a number another deal or Pre-Con project
   * holds, and logs the correction on the deal.
   */
  const renameDeal = React.useCallback(async (id: string, jobNumber: string, name: string): Promise<string | null> => {
    const res = await fetch(`/api/deals/${id}/number`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ job_number: jobNumber, name }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.deal) return json.error ?? "Could not save.";
    setDeals((list) => list.map((d) => (d.id === id ? { ...d, ...json.deal } : d)));
    return null;
  }, []);

  const cellEdit: CellEdit = { patch: patchDeal, setStage: setDealStage, rename: renameDeal, canWrite };

  const selection: Selection = {
    ids: selected, toggleOne, toggleAll,
    allChecked: orderedIds.length > 0 && visibleSelected.length === orderedIds.length,
  };


  // Kanban drag-to-move: optimistic stage update, then persist + refresh.
  const moveStage = React.useCallback(async (id: string, to: DealStage) => {
    setDeals((prev) => prev.map((d) => (d.id === id ? { ...d, stage: to } : d)));
    const res = await fetch(`/api/deals/${id}/stage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to, patch: to === "lost_on_hold" ? { lost_reason: "moved on board" } : {} }),
    });
    if (!res.ok) { const j = await res.json().catch(() => ({})); alert(j.error || "Couldn't move deal."); }
    await refresh();
  }, [refresh]);

  const openDeals = deals.filter((d) => DEAL_STAGE_META[d.stage].open);
  const stats = {
    open: openDeals.length,
    // A range counts at its midpoint.
    value: openDeals.reduce((sum, d) => sum + (dealValueMid(d) ?? 0), 0),
    won: deals.filter((d) => d.stage === "closed_won").length,
    dueToday: deals.filter((d) => d.next_action_due && d.next_action_due <= new Date().toISOString().slice(0, 10) && DEAL_STAGE_META[d.stage].open).length,
  };

  return (
    <div className="flex h-[calc(100vh-56px)] flex-col">
      {/* Header + stat cards */}
      <div className="shrink-0 border-b border-border bg-card px-4 py-4 md:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground">CRM</div>
            <TitleRow>
              <h1 className="font-display text-2xl font-semibold tracking-tight">Pipeline</h1>
              {/* Live count of the deals shown (follows search and filters). */}
              <CountPill count={filtered.length} noun="deal" />
            </TitleRow>
            <p className="mt-1 text-sm text-muted-foreground">Leads and opportunities from first inquiry to Closed Won.</p>
          </div>
          <div className="flex items-center gap-2">
            <StatsToggle shown={showStats} onToggle={toggleStats} />
            {canWrite && (
              <>
                <Button variant="outline" size="sm" onClick={() => setShowAdd(true)}><UserPlus className="h-4 w-4" /> Add to Pipeline</Button>
                <Button variant="accent" size="sm" onClick={() => setShowCreate(true)}><Plus className="h-4 w-4" /> Add Deal</Button>
              </>
            )}
          </div>
        </div>
        {holdOn && <PipelineTabs active="pipeline" hold={deals.filter((d) => d.stage === "on_hold").length} />}
        {showStats ? <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
          <StatCard icon={ListChecks} label="Tasks" value={String(openTasks)} tone={openTasks ? "warning" : "muted"} />
          <StatCard icon={TrendingUp} label="Open deals" value={String(stats.open)} tone="accent" />
          <StatCard icon={TrendingUp} label="Pipeline value" value={money(stats.value)} tone="success" />
          <StatCard icon={Trophy} label="Closed Won" value={String(stats.won)} tone="success" />
          <StatCard icon={CalendarDays} label="Follow-ups due" value={String(stats.dueToday)} tone={stats.dueToday ? "warning" : "muted"} />
        </div> : null}
      </div>

      {/* Toolbar: view switcher + filters */}
      <div className="shrink-0 border-b border-border px-4 py-2.5 md:px-6">
        <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
          <div className="relative w-[200px] shrink-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search deals, job #…" aria-label="Search deals"
              className="h-8 w-full rounded-md border border-border bg-background pl-8 pr-3 text-sm outline-none focus:border-accent" />
          </div>
          <FiltersMenu
            stage={stageFilter} onStage={setStageFilter} owner={ownerFilter} onOwner={setOwnerFilter} owners={owners}
            jobType={jobTypeFilter} onJobType={setJobTypeFilter} from={dateFrom} to={dateTo} onFrom={setDateFrom} onTo={setDateTo}
            archived={showArchived} onArchived={setShowArchived} onClear={() => { setOwnerFilter("all"); setStageFilter("all"); setJobTypeFilter("all"); setDateFrom(""); setDateTo(""); setShowArchived(false); }}
          />
          <Select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="w-[132px] [&>button]:h-8" aria-label="Sort deals">
            {SORT_OPTIONS.map(([key, label]) => <option key={key} value={key}>Sort: {label}</option>)}
          </Select>
          <div className="ml-auto flex items-center gap-2">
            {view === "table"
              ? <ViewOptions all={TABLE_COLUMNS} columns={tableCols.columns} onChange={tableCols.setColumns} defaults={tableCols.defaults} pinned={["Job #", "Job name"]} />
              : <ViewOptions all={LIST_COLUMNS} columns={listCols.columns} onChange={listCols.setColumns} defaults={listCols.defaults} pinned={["Job #", "Job name"]} disabled={view !== "list"} disabledHint="View options apply to the List and Table views" />}
            <ViewSwitcher views={VIEWS} value={view} onChange={setView} />
          </div>
        </div>
      </div>

      {/* View area */}
      <div className="flex-1 overflow-auto px-4 py-4 md:px-6">
        {/* Projects from Pre-Con or Jobs pinned to the Pipeline (not counted in its totals). */}
        <PinnedStrip area="pipeline" className="mb-3" />
        {filtered.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
            {deals.length === 0 ? <>No deals yet. {canWrite && "Use “Add Deal” or “Add to Pipeline” to get started."}</> : "No deals match the current filters."}
          </div>
        ) : view === "list" ? (
          <ListView deals={ordered} ownerName={ownerName} onOpen={openDeal} renderActions={renderActions} reorder={reorder} sortState={sortState} selection={selection} columns={listCols.columns} />
        ) : view === "table" ? (
          <TableView deals={ordered} ownerName={ownerName} onOpen={openDeal} renderActions={renderActions} reorder={reorder} sortState={sortState} selection={selection} edit={cellEdit} owners={owners} columns={tableCols.columns} />
        ) : view === "kanban" ? (
          <KanbanView deals={ordered} onOpen={openDeal} canWrite={canWrite} onMove={moveStage} renderActions={renderActions} />
        ) : view === "calendar" ? (
          <CalendarView deals={ordered} onOpen={openDeal} renderActions={renderActions} />
        ) : (
          <MapView deals={ordered} onOpen={openDeal} canWrite={canWrite} isSuperAdmin={isSuperAdmin} onChanged={() => void refresh()} />
        )}
      </div>

      <BulkBar
        ids={visibleSelected}
        owners={owners}
        canWrite={canWrite}
        isSuperAdmin={isSuperAdmin}
        showingArchived={showArchived}
        onClear={() => setSelected(new Set())}
        onDone={async () => { setSelected(new Set()); await refresh(); }}
        onShare={setBulkShare}
      />
      {bulkShare && (
        <ShareDialog
          ids={visibleSelected}
          name={`${visibleSelected.length} deal${visibleSelected.length === 1 ? "" : "s"}`}
          channel={bulkShare}
          onClose={() => setBulkShare(null)}
          onDone={() => setBulkShare(null)}
        />
      )}

      {showCreate && (
        <DealFormModal
          owners={owners} contacts={contacts} title="Add Deal"
          onClose={() => setShowCreate(false)}
          onSaved={async () => { setShowCreate(false); await refresh(); }}
        />
      )}
      {showAdd && (
        <AddToPipelineModal
          contacts={contacts} quotes={quotes} submissions={submissions} deals={deals}
          onClose={() => setShowAdd(false)}
          onAdded={async () => { setShowAdd(false); await refresh(); }}
        />
      )}
    </div>
  );
}


/** Drag to place a deal, or nudge it one row with the arrows. */
export type Reorder = {
  onMove: (id: string, dir: -1 | 1) => void;
  onDrop: (dragId: string, targetId: string) => void;
  count: number;
};

const DEAL_DND_MIME = "application/x-cmi-deal";

/**
 * The grip-and-arrows cell.
 *
 * Arrows sit alongside dragging because a one-row nudge is fiddly to drag, and
 * because drag-and-drop is unusable with a keyboard or on a phone.
 */
function ReorderCell({ id, index, reorder }: { id: string; index: number; reorder: Reorder }) {
  return (
    <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
      <GripVertical className="h-3.5 w-3.5 cursor-grab text-muted-foreground/50" aria-hidden />
      <div className="flex flex-col">
        <button
          type="button" aria-label="Move up" disabled={index === 0}
          onClick={() => reorder.onMove(id, -1)}
          className="rounded p-0.5 text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-25"
        >
          <ChevronUp className="h-3 w-3" />
        </button>
        <button
          type="button" aria-label="Move down" disabled={index === reorder.count - 1}
          onClick={() => reorder.onMove(id, 1)}
          className="rounded p-0.5 text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-25"
        >
          <ChevronDown className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}

/** Row drag handlers, shared by the list and table views. */
function useRowDrag(reorder: Reorder | null) {
  const [dragId, setDragId] = React.useState<string | null>(null);
  const [overId, setOverId] = React.useState<string | null>(null);

  const rowProps = React.useCallback((id: string) => {
    if (!reorder) return {};
    return {
      draggable: true,
      onDragStart: (e: React.DragEvent) => {
        setDragId(id);
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData(DEAL_DND_MIME, id);
      },
      onDragOver: (e: React.DragEvent) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setOverId((cur) => (cur === id ? cur : id));
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        const from = e.dataTransfer.getData(DEAL_DND_MIME) || dragId;
        setDragId(null); setOverId(null);
        if (from) reorder.onDrop(from, id);
      },
      onDragEnd: () => { setDragId(null); setOverId(null); },
    };
  }, [reorder, dragId]);

  return { dragId, overId, rowProps };
}


export type SortDir = "asc" | "desc";
export type SortState = { key: SortKey; dir: SortDir; onSort: (key: SortKey) => void };
export type Selection = {
  ids: Set<string>;
  toggleOne: (id: string) => void;
  toggleAll: () => void;
  allChecked: boolean;
};

/**
 * A column header you can sort by.
 *
 * Every sortable column shows its arrow all the time — a hover-only affordance
 * is invisible to anyone who has not already guessed it is there. The inactive
 * ones are muted and the active one is accent-coloured and bold, so the header
 * row still reads as a header rather than a row of buttons.
 */
function SortableTh({
  label, sortKey, state, className, align = "left", style, extra,
}: {
  label: string;
  sortKey: SortKey;
  state?: SortState;
  className?: string;
  align?: "left" | "right";
  style?: React.CSSProperties;
  /** Rendered after the label, e.g. the Table view's column resize handle. */
  extra?: React.ReactNode;
}) {
  if (!state) return <th className={cn("px-3 py-2 font-medium", className)} style={style}>{label}{extra}</th>;
  const active = state.key === sortKey;
  const Icon = !active ? ArrowUpDown : state.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <th className={cn("px-3 py-2 font-medium", className)} style={style}>
      <button
        type="button"
        onClick={() => state.onSort(sortKey)}
        aria-label={`Sort by ${label}`}
        className={cn(
          "inline-flex items-center gap-1 rounded px-1 py-0.5 transition hover:bg-muted hover:text-foreground",
          align === "right" && "flex-row-reverse",
          active && "bg-accent/10 font-semibold text-accent",
        )}
      >
        {label}
        <Icon className={cn("h-3.5 w-3.5 shrink-0", active ? "text-accent" : "text-muted-foreground/60")} />
      </button>
      {extra}
    </th>
  );
}

/** A row checkbox. Stops propagation so ticking never opens the deal. */
function RowCheck({ id, selection }: { id: string; selection?: Selection }) {
  if (!selection) return null;
  return (
    <td className="w-8 px-2" onClick={(e) => e.stopPropagation()}>
      <input
        type="checkbox"
        aria-label="Select deal"
        checked={selection.ids.has(id)}
        onChange={() => selection.toggleOne(id)}
      />
    </td>
  );
}

function HeadCheck({ selection }: { selection?: Selection }) {
  if (!selection) return null;
  return (
    <th className="w-8 px-2 py-2">
      <input
        type="checkbox"
        aria-label="Select all deals"
        checked={selection.allChecked}
        onChange={selection.toggleAll}
      />
    </th>
  );
}


// ─── List view (roomy rows) ───────────────────────────────────────
function ListView({ deals, ownerName, onOpen, renderActions, reorder, sortState, selection, columns }: { deals: Deal[]; ownerName: (id: string | null) => string; onOpen: (id: string) => void; renderActions: (d: Deal) => React.ReactNode; reorder: Reorder | null; sortState?: SortState; selection?: Selection; columns: ListCol[] }) {
  const today = new Date().toISOString().slice(0, 10);
  const show = (k: ListCol) => columns.includes(k);
  const { dragId, overId, rowProps } = useRowDrag(reorder);
  return (
    // relative: keeps the header's screen-reader-only labels inside the scroll box
    // (absolutely positioned, they otherwise widen the whole page on phones).
    <div className="relative overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
          <tr>
            <HeadCheck selection={selection} />
            {reorder && <th className="w-14 px-2 py-2"><span className="sr-only">Reorder</span></th>}
            <SortableTh label="Job #" sortKey="job_number" state={sortState} className="w-28" />
            <SortableTh label="Job name" sortKey="title" state={sortState} />
            {show("stage") && <SortableTh label="Stage" sortKey="stage" state={sortState} />}
            {show("value") && <SortableTh label="Value" sortKey="value" state={sortState} className="text-right" align="right" />}
            {show("owner") && <SortableTh label="Owner" sortKey="owner" state={sortState} />}
            {show("activity") && <SortableTh label="Last activity" sortKey="activity" state={sortState} />}
            {show("next_action") && <th className="px-3 py-2 font-medium">Next action</th>}
            {show("job_type") && <th className="px-3 py-2 font-medium">Job type</th>}
            {show("close") && <SortableTh label="Expected close" sortKey="close" state={sortState} />}
            {show("probability") && <th className="px-3 py-2 text-right font-medium">Prob.</th>}
            {show("source") && <th className="px-3 py-2 font-medium">Source</th>}
            <th className="w-10 px-3 py-2"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {deals.map((d, i) => {
            const overdue = d.next_action_due && d.next_action_due < today;
            return (
              // The whole row opens the deal; edits happen in the detail view or the Table view.
              <tr
                key={d.id}
                {...rowProps(d.id)}
                role="link"
                tabIndex={0}
                aria-label={`Open ${d.title}`}
                onClick={() => onOpen(d.id)}
                onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) onOpen(d.id); }}
                className={cn(
                  "group/row cursor-pointer border-t border-border transition hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none",
                  dragId === d.id && "opacity-40",
                  overId === d.id && dragId !== d.id && "border-t-2 border-t-accent",
                )}
              >
                <RowCheck id={d.id} selection={selection} />
                {reorder && <td className="px-2 py-2.5"><ReorderCell id={d.id} index={i} reorder={reorder} /></td>}
                {/* Job number, then the name (the title starts with the number, so it's trimmed off). */}
                <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs text-muted-foreground">{d.job_number ?? "—"}</td>
                <td className="px-3 py-2.5"><div className="font-medium group-hover/row:text-accent">{dealName(d)}</div></td>
                {show("stage") && <td className="px-3 py-2.5"><StageBadge stage={d.stage} /></td>}
                {show("value") && (
                  <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                    {dealMoney(d)}
                    {d.estimated_value != null && formatDealRange(d, (n) => money(n)) ? <div className="text-[11px] text-muted-foreground">{formatDealRange(d, (n) => money(n))}</div> : null}
                  </td>
                )}
                {show("owner") && <td className="px-3 py-2.5 text-muted-foreground">{ownerName(d.owner_id)}</td>}
                {show("activity") && <td className="px-3 py-2.5 text-muted-foreground">{d.last_activity_at ? `${daysSince(d.last_activity_at)}d ago` : "—"}</td>}
                {show("next_action") && (
                  <td className="max-w-[240px] px-3 py-2.5">
                    {d.next_action ? <div className="max-w-[220px] truncate">{d.next_action}</div> : <span className="text-muted-foreground">—</span>}
                    {d.next_action_due && <div className={cn("text-[11px]", overdue ? "text-destructive" : "text-muted-foreground")}>{fmtDate(d.next_action_due)}{overdue ? " · overdue" : ""}</div>}
                  </td>
                )}
                {show("job_type") && <td className="px-3 py-2.5 text-muted-foreground">{d.job_type ?? "—"}</td>}
                {show("close") && <td className="px-3 py-2.5 text-muted-foreground">{d.expected_close_date ? fmtDate(d.expected_close_date) : "—"}</td>}
                {show("probability") && <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">{d.probability != null ? `${d.probability}%` : "—"}</td>}
                {show("source") && <td className="px-3 py-2.5 capitalize text-muted-foreground">{d.source ? d.source.replace(/_/g, " ") : "—"}</td>}
                <td className="px-3 py-2.5 text-right" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>{renderActions(d)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Table view (a spreadsheet: edit in place, Tab between cells) ──
const SOURCE_OPTIONS = [{ value: "", label: "—" }, ...DEAL_SOURCES.map((s) => ({ value: s, label: s.replace(/_/g, " ") }))];
const JOB_TYPE_OPTIONS = [{ value: "", label: "—" }, ...JOB_TYPES.map((t) => ({ value: t, label: t }))];
// Starting widths (px) for the Table view's resizable columns. They're also
// the proportions: when there's spare room every column grows by the same
// factor, so hiding columns widens all the rest rather than just Job name.
const TABLE_COL_WIDTHS: Record<string, number> = {
  job_number: 96, title: 240, stage: 160, owner: 160, job_type: 168, value: 128, value_low: 128, value_high: 128,
  probability: 88, close: 144, source: 144, next_action: 220, due: 144,
};
const TABLE_COL_ORDER: TableCol[] = ["stage", "owner", "job_type", "value", "value_low", "value_high", "probability", "close", "source", "next_action", "due"];
const STAGE_OPTIONS = DEAL_STAGES.map((st) => ({ value: st, label: DEAL_STAGE_META[st]?.label ?? st }));

function TableView({ deals, ownerName, onOpen, renderActions, reorder, sortState, selection, edit, owners, columns }: { deals: Deal[]; ownerName: (id: string | null) => string; onOpen: (id: string) => void; renderActions: (d: Deal) => React.ReactNode; reorder: Reorder | null; sortState?: SortState; selection?: Selection; edit: CellEdit; owners: OwnerOption[]; columns: TableCol[] }) {
  const show = (k: TableCol) => columns.includes(k);
  const ownerOptions = [{ value: "", label: "Unassigned" }, ...owners.map((o) => ({ value: o.id, label: o.name }))];
  const ro = !edit.canWrite;
  const text = (d: Deal, field: keyof Deal) => (raw: string) => edit.patch(d.id, { [field]: raw.trim() || null } as Partial<Deal>);
  const num = (d: Deal, field: "estimated_value" | "estimated_low_value" | "estimated_high_value" | "probability", max?: number) => async (raw: string) => {
    const clean = raw.replace(/[^0-9.]/g, "");
    const n = clean === "" ? null : Number(clean);
    if (n !== null && (!Number.isFinite(n) || (max != null && n > max))) return max != null ? `Enter 0–${max}.` : "Not a number.";
    if (field === "estimated_low_value" || field === "estimated_high_value") {
      const lo = field === "estimated_low_value" ? n : d.estimated_low_value ?? null;
      const hi = field === "estimated_high_value" ? n : d.estimated_high_value ?? null;
      const bad = rangeError(lo, hi);
      if (bad) return bad;
    }
    return edit.patch(d.id, { [field]: n } as Partial<Deal>);
  };
  const th = "relative border-b border-r border-border px-2 py-2 font-medium last:border-r-0";
  const td = "border-b border-r border-border p-0 align-middle";
  // Resizable columns, fixed layout: each column gets an exact pixel width.
  // Resized columns keep their width; the rest share the spare room in
  // proportion; if they don't fit, the table scrolls sideways.
  const widths = useColumnWidths("cmi:pipeline:table-widths", TABLE_COL_WIDTHS);
  const [box, boxWidth] = useElementWidth<HTMLDivElement>();
  const shownKeys: string[] = ["job_number", "title", ...TABLE_COL_ORDER.filter((k) => show(k))];
  const fixedPx = (selection ? 32 : 0) + (reorder ? 56 : 0) + 36 + 40; // checkbox, reorder, open, actions
  const sized = widths.layout(shownKeys, boxWidth > 0 ? Math.max(0, boxWidth - fixedPx) : 0);
  const w = (k: string): React.CSSProperties => ({ width: sized.widths[k] });
  const handle = (k: string, label: string) => <ResizeHandle col={k} label={label} widths={widths} />;
  // A plain (unsortable) header with a resize handle.
  const plainTh = (k: TableCol, label: string, right?: boolean) => (
    <th className={cn(th, right && "text-right")} style={w(k)}>{label}{handle(k, label)}</th>
  );
  return (
    <div ref={box} className="relative overflow-x-auto rounded-lg border border-border" data-sheet>
      {edit.canWrite || widths.customized ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-3 py-1.5 text-[11px] text-muted-foreground">
          <span>{edit.canWrite ? "Click a cell to edit. Tab / Shift+Tab move across, Enter or ↑/↓ move down and up, Esc undoes. Changes save when you leave the cell. " : ""}Drag a column&apos;s edge to resize it.</span>
          {widths.customized ? <button type="button" onClick={widths.resetAll} className="rounded px-1.5 py-0.5 font-medium text-accent transition hover:bg-accent/10">Reset column widths</button> : null}
        </div>
      ) : null}
      <table className="table-fixed border-collapse text-sm" style={{ width: sized.total + fixedPx }}>
        <thead className="bg-muted/50 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
          <tr>
            <HeadCheck selection={selection} />
            {reorder && <th className="w-14 px-2 py-2"><span className="sr-only">Reorder</span></th>}
            <SortableTh label="Job #" sortKey="job_number" state={sortState} className={th} style={w("job_number")} extra={handle("job_number", "Job #")} />
            <SortableTh label="Job name" sortKey="title" state={sortState} className={th} style={w("title")} extra={handle("title", "Job name")} />
            {show("stage") && <SortableTh label="Stage" sortKey="stage" state={sortState} className={th} style={w("stage")} extra={handle("stage", "Stage")} />}
            {show("owner") && <SortableTh label="Owner" sortKey="owner" state={sortState} className={th} style={w("owner")} extra={handle("owner", "Owner")} />}
            {show("job_type") && plainTh("job_type", "Job type")}
            {show("value") && <SortableTh label="Value" sortKey="value" state={sortState} className={cn(th, "text-right")} align="right" style={w("value")} extra={handle("value", "Value")} />}
            {show("value_low") && plainTh("value_low", "Est. low", true)}
            {show("value_high") && plainTh("value_high", "Est. high", true)}
            {show("probability") && plainTh("probability", "Prob. %", true)}
            {show("close") && <SortableTh label="Close" sortKey="close" state={sortState} className={th} style={w("close")} extra={handle("close", "Close")} />}
            {show("source") && plainTh("source", "Source")}
            {show("next_action") && plainTh("next_action", "Next action")}
            {show("due") && plainTh("due", "Due")}
            <th className="w-9 border-b border-border px-1 py-2"><span className="sr-only">Open</span></th>
            <th className="w-10 border-b border-border px-3 py-2"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {deals.map((d, i) => {
            const base = { row: i, disabled: ro };
            return (
              <tr key={d.id} className="group/row transition hover:bg-muted/20">
                <RowCheck id={d.id} selection={selection} />
                {reorder && <td className="border-b border-border px-2 py-1"><ReorderCell id={d.id} index={i} reorder={reorder} /></td>}
                {/* Number and name edit separately but save together, keeping the title's leading number in step. */}
                <td className={cn(td, "font-mono text-[11px]")}>
                  {edit.rename && d.job_number
                    ? <SheetInput {...base} col={12} label={`Job number, ${d.title}`} value={d.job_number} save={(raw) => edit.rename!(d.id, raw.trim(), dealName(d))} placeholder="26_058" />
                    : <span className="block truncate px-2 text-muted-foreground">{d.job_number ?? "—"}</span>}
                </td>
                <td className={td}>
                  {edit.rename && d.job_number
                    ? <SheetInput {...base} col={0} label={`Deal name, ${d.title}`} value={dealName(d)} save={async (raw) => (raw.trim() ? edit.rename!(d.id, d.job_number!, raw.trim()) : "A deal needs a name.")} />
                    : <SheetInput {...base} col={0} label={`Deal name, ${d.title}`} value={d.title ?? ""} save={async (raw) => (raw.trim() ? edit.patch(d.id, { title: raw.trim() }) : "A deal needs a name.")} />}
                </td>
                {show("stage") && <td className={td}><SheetSelect {...base} col={1} label="Stage" value={d.stage} options={STAGE_OPTIONS} save={(raw) => edit.setStage(d.id, raw as DealStage)} /></td>}
                {show("owner") && <td className={td}>{ro ? <span className="block truncate px-2 text-muted-foreground">{ownerName(d.owner_id)}</span> : <SheetSelect {...base} col={2} label="Owner" value={d.owner_id ?? ""} options={ownerOptions} save={(raw) => edit.patch(d.id, { owner_id: raw || null })} />}</td>}
                {show("job_type") && <td className={td}><SheetSelect {...base} col={3} label="Job type" value={d.job_type ?? ""} options={JOB_TYPE_OPTIONS} save={(raw) => edit.patch(d.id, { job_type: raw || null })} /></td>}
                {show("value") && <td className={td}><SheetInput {...base} col={4} label="Value" type="number" align="right" value={d.estimated_value == null ? "" : String(d.estimated_value)} save={num(d, "estimated_value")} placeholder="$" /></td>}
                {show("value_low") && <td className={td}><SheetInput {...base} col={10} label="Estimated low" type="number" align="right" value={d.estimated_low_value == null ? "" : String(d.estimated_low_value)} save={num(d, "estimated_low_value")} placeholder="$" /></td>}
                {show("value_high") && <td className={td}><SheetInput {...base} col={11} label="Estimated high" type="number" align="right" value={d.estimated_high_value == null ? "" : String(d.estimated_high_value)} save={num(d, "estimated_high_value")} placeholder="$" /></td>}
                {show("probability") && <td className={td}><SheetInput {...base} col={5} label="Probability" type="number" align="right" value={d.probability == null ? "" : String(d.probability)} save={num(d, "probability", 100)} /></td>}
                {show("close") && <td className={td}><SheetInput {...base} col={6} label="Expected close" type="date" value={d.expected_close_date ?? ""} save={text(d, "expected_close_date")} /></td>}
                {show("source") && <td className={td}><SheetSelect {...base} col={7} label="Source" value={d.source ?? ""} options={SOURCE_OPTIONS} save={(raw) => edit.patch(d.id, { source: raw || null })} /></td>}
                {show("next_action") && <td className={td}><SheetInput {...base} col={8} label="Next action" value={d.next_action ?? ""} save={text(d, "next_action")} /></td>}
                {show("due") && <td className={td}><SheetInput {...base} col={9} label="Next action due" type="date" value={d.next_action_due ?? ""} save={text(d, "next_action_due")} /></td>}
                <td className="border-b border-border px-1">
                  <button type="button" onClick={() => onOpen(d.id)} aria-label={`Open ${d.title}`} title="Open deal" className="rounded p-1 text-muted-foreground transition hover:bg-muted hover:text-foreground">
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>
                </td>
                <td className="border-b border-border px-3 py-1 text-right">{renderActions(d)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Kanban view (drag a card between stages) ─────────────────────
function KanbanView({ deals, onOpen, canWrite, onMove, renderActions }: { deals: Deal[]; onOpen: (id: string) => void; canWrite: boolean; onMove: (id: string, to: DealStage) => void; renderActions: (d: Deal) => React.ReactNode }) {
  const [dragId, setDragId] = React.useState<string | null>(null);
  const [overStage, setOverStage] = React.useState<DealStage | null>(null);
  const cols = DEAL_STAGES;
  return (
    <div className="flex gap-3 overflow-x-auto pb-2">
      {cols.map((s) => {
        const m = DEAL_STAGE_META[s];
        const items = deals.filter((d) => d.stage === s);
        const total = items.reduce((sum, d) => sum + (dealValueMid(d) ?? 0), 0);
        return (
          <div key={s}
            onDragOver={(e) => { if (canWrite && dragId) { e.preventDefault(); if (overStage !== s) setOverStage(s); } }}
            onDrop={() => { if (canWrite && dragId) onMove(dragId, s); setDragId(null); setOverStage(null); }}
            className={cn("flex w-64 shrink-0 flex-col rounded-lg border bg-muted/20", overStage === s ? "border-accent ring-1 ring-accent" : "border-border")}>
            <div className="flex items-center justify-between border-b border-border px-3 py-2">
              <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", TONE_CLASS[m.tone])}>{m.label}</span>
              {s !== "closed_won" && <span className="text-[11px] text-muted-foreground">{items.length} · {money(total)}</span>}
            </div>
            <div className="flex-1 space-y-2 p-2">
              {items.map((d) => (
                <div key={d.id} draggable={canWrite} onDragStart={() => setDragId(d.id)} onDragEnd={() => { setDragId(null); setOverStage(null); }}
                  onClick={() => onOpen(d.id)}
                  className={cn("cursor-pointer rounded-md border border-border bg-card p-2.5 text-sm shadow-sm transition hover:border-accent/50", dragId === d.id && "opacity-40")}>
                  <div className="flex items-start justify-between gap-1">
                    <div className="min-w-0 flex-1 leading-tight">
                      <div className="font-medium">{dealName(d)}</div>
                      {d.job_number && <div className="font-mono text-[11px] text-muted-foreground">{d.job_number}</div>}
                    </div>
                    <div className="-mr-1 -mt-1 shrink-0">{renderActions(d)}</div>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>{dealMoney(d)}</span>
                    {d.expected_close_date && <span>{fmtDate(d.expected_close_date)}</span>}
                  </div>
                </div>
              ))}
              {items.length === 0 && <div className="rounded-md border border-dashed border-border px-2 py-6 text-center text-[11px] text-muted-foreground">{s === "closed_won" ? "Drop here to send to Pre-Con" : "Drop here"}</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Calendar view (deals on their expected close date) ───────────
function CalendarView({ deals, onOpen, renderActions }: { deals: Deal[]; onOpen: (id: string) => void; renderActions: (d: Deal) => React.ReactNode }) {
  const [cursor, setCursor] = React.useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const first = new Date(cursor.y, cursor.m, 1);
  const startDay = first.getDay();
  const daysInMonth = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(startDay).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  const byDay = new Map<number, Deal[]>();
  for (const d of deals) {
    if (!d.expected_close_date) continue;
    const dt = new Date(d.expected_close_date);
    if (dt.getFullYear() === cursor.y && dt.getMonth() === cursor.m) {
      const day = dt.getDate();
      byDay.set(day, [...(byDay.get(day) ?? []), d]);
    }
  }
  const monthLabel = first.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const shift = (delta: number) => setCursor((c) => { const m = c.m + delta; return { y: c.y + Math.floor(m / 12), m: ((m % 12) + 12) % 12 }; });
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <div className="font-display text-lg font-semibold">{monthLabel}</div>
        <div className="flex items-center gap-1">
          <button onClick={() => shift(-1)} className="grid h-8 w-8 place-items-center rounded-md border border-border hover:bg-muted"><ChevronLeft className="h-4 w-4" /></button>
          <button onClick={() => setCursor(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; })} className="rounded-md border border-border px-2.5 py-1.5 text-xs hover:bg-muted">Today</button>
          <button onClick={() => shift(1)} className="grid h-8 w-8 place-items-center rounded-md border border-border hover:bg-muted"><ChevronRight className="h-4 w-4" /></button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-border bg-border text-xs">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d} className="bg-muted/50 px-2 py-1.5 text-center font-medium text-muted-foreground">{d}</div>)}
        {cells.map((day, i) => (
          <div key={i} className="min-h-[92px] bg-card p-1.5">
            {day && <div className="mb-1 text-[11px] text-muted-foreground">{day}</div>}
            <div className="space-y-1">
              {(byDay.get(day ?? -1) ?? []).map((d) => (
                <div key={d.id} className="flex items-center gap-0.5">
                  <button onClick={() => onOpen(d.id)} className="min-w-0 flex-1 truncate rounded bg-accent/15 px-1.5 py-0.5 text-left text-[11px] font-medium text-accent hover:bg-accent/25" title={`${d.title} · ${dealMoney(d)}`}>{d.title}</button>
                  <span className="shrink-0">{renderActions(d)}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">Deals are placed on their expected close date. Set a close date on a deal to see it here.</p>
    </div>
  );
}

// ─── Map view (Leaflet, deal pins by geocoded location) ───────────
const OSM_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const DEFAULT_CENTER: [number, number] = [33.4484, -112.074]; // Phoenix, AZ

function MapView({
  deals, onOpen, canWrite, isSuperAdmin, onChanged,
}: {
  deals: Deal[]; onOpen: (id: string) => void; canWrite: boolean; isSuperAdmin: boolean; onChanged: () => void;
}) {
  // Leaflet popups are raw HTML, so the popup links to this React action bar
  // instead of trying to render the menu inside the popup.
  const [selected, setSelected] = React.useState<Deal | null>(null);
  const mapEl = React.useRef<HTMLDivElement>(null);
  const mapRef = React.useRef<import("leaflet").Map | null>(null);
  const markersRef = React.useRef<import("leaflet").LayerGroup | null>(null);
  const [ready, setReady] = React.useState(false);
  const openRef = React.useRef(onOpen);
  React.useEffect(() => { openRef.current = onOpen; }, [onOpen]);
  const selectRef = React.useRef(setSelected);
  React.useEffect(() => { selectRef.current = setSelected; }, []);

  const mapped = React.useMemo(() => deals.filter((d) => d.latitude != null && d.longitude != null), [deals]);
  const unmapped = deals.length - mapped.length;

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !mapEl.current || mapRef.current) return;
      const map = L.map(mapEl.current, { center: DEFAULT_CENTER, zoom: 10, scrollWheelZoom: true });
      L.tileLayer(OSM_URL, { attribution: "© OpenStreetMap", maxZoom: 19 }).addTo(map);
      markersRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      setReady(true);
    })();
    return () => { cancelled = true; mapRef.current?.remove(); mapRef.current = null; };
  }, []);

  React.useEffect(() => {
    if (!ready || !mapRef.current || !markersRef.current) return;
    (async () => {
      const L = (await import("leaflet")).default;
      const group = markersRef.current!;
      group.clearLayers();
      const bounds: [number, number][] = [];
      for (const d of mapped) {
        const lat = d.latitude as number, lng = d.longitude as number;
        bounds.push([lat, lng]);
        const icon = L.divIcon({
          className: "cmi-deal-pin",
          html: `<span style="display:block;width:16px;height:16px;border-radius:9999px;background:#c2410c;border:2px solid white;box-shadow:0 0 0 1px rgba(0,0,0,.3)"></span>`,
          iconSize: [16, 16], iconAnchor: [8, 8],
        });
        const m = L.marker([lat, lng], { icon }).addTo(group);
        const btnId = `deal-open-${d.id}`;
        const actId = `deal-actions-${d.id}`;
        m.bindPopup(`<strong>${d.title}</strong><br/>${d.full_address ?? ""}<br/>${dealMoney(d)}<br/><a href="#" id="${btnId}">Open deal →</a> &nbsp;·&nbsp; <a href="#" id="${actId}">Actions</a>`);
        m.on("popupopen", () => {
          const open = document.getElementById(btnId);
          if (open) open.onclick = (e) => { e.preventDefault(); openRef.current(d.id); };
          const act = document.getElementById(actId);
          if (act) act.onclick = (e) => { e.preventDefault(); selectRef.current(d); };
        });
      }
      if (bounds.length) mapRef.current!.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
    })();
  }, [mapped, ready]);

  return (
    <div className="space-y-2">
      <div ref={mapEl} className="h-[calc(100vh-260px)] min-h-[360px] w-full overflow-hidden rounded-lg border border-border" />
      <p className="text-[11px] text-muted-foreground">
        {mapped.length} of {deals.length} deals plotted.{unmapped > 0 && ` ${unmapped} without a geocoded location — add a project address on the deal to place it.`}
      </p>

      {selected && (
        <div className="fixed bottom-6 left-1/2 z-[60] w-[min(92vw,34rem)] -translate-x-1/2 rounded-lg border border-border bg-card p-3 shadow-xl">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-sm font-medium">{[selected.job_number, selected.title].filter(Boolean).join("_")}</span>
            <button type="button" aria-label="Close actions" onClick={() => setSelected(null)} className="rounded p-1 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
          </div>
          <DealActions
            row={selected} variant="bar" canWrite={canWrite} isSuperAdmin={isSuperAdmin}
            onChanged={onChanged} onRemoved={() => setSelected(null)} onOpen={onOpen}
          />
        </div>
      )}
    </div>
  );
}

/** One "Filters" button with a mega-menu panel: Stage, Owner, Job type,
 *  Expected close and archived, each in its own column. */
function FiltersMenu({
  stage, onStage, owner, onOwner, owners, jobType, onJobType, from, to, onFrom, onTo, archived, onArchived, onClear,
}: {
  stage: DealStage | "all"; onStage: (v: DealStage | "all") => void;
  owner: string; onOwner: (v: string) => void; owners: OwnerOption[];
  jobType: string; onJobType: (v: string) => void;
  from: string; to: string; onFrom: (v: string) => void; onTo: (v: string) => void;
  archived: boolean; onArchived: (v: boolean) => void; onClear: () => void;
}) {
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
  const count = [stage !== "all", owner !== "all", jobType !== "all", Boolean(from || to), archived].filter(Boolean).length;
  const stages: [DealStage | "all", string][] = [["all", "All stages"], ...DEAL_STAGES.filter((s) => s !== "closed_won").map((s) => [s, DEAL_STAGE_META[s].label] as [DealStage, string])];
  const ownerOpts: [string, string][] = [["all", "All owners"], ...owners.map((o) => [o.id, o.name] as [string, string])];
  const jobOpts: [string, string][] = [["all", "All job types"], ...JOB_TYPES.map((j) => [j, j] as [string, string])];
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
        <div role="dialog" aria-label="Filter deals" className="absolute left-0 z-30 mt-1 w-[min(760px,calc(100vw-2rem))] rounded-lg border border-border bg-card shadow-lg">
          <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <FilterColumn title="Stage" options={stages} value={stage} onPick={(v) => onStage(v as DealStage | "all")} />
            <FilterColumn title="Owner" options={ownerOpts} value={owner} onPick={onOwner} />
            <FilterColumn title="Job type" options={jobOpts} value={jobType} onPick={onJobType} />
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Expected close</div>
              <label className="block space-y-1 text-xs text-muted-foreground">From<Input type="date" value={from} onChange={(e) => onFrom(e.target.value)} /></label>
              <label className="block space-y-1 text-xs text-muted-foreground">To<Input type="date" value={to} onChange={(e) => onTo(e.target.value)} /></label>
              <div className="pt-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Archived</div>
              <button type="button" role="switch" aria-checked={archived} onClick={() => onArchived(!archived)}
                className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                <span>Show archived deals</span>
                <span className={cn("relative h-5 w-9 rounded-full transition", archived ? "bg-accent" : "bg-muted-foreground/30")}>
                  <span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-card shadow transition-all", archived ? "left-[18px]" : "left-0.5")} />
                </span>
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-border px-4 py-2.5">
            <button type="button" className="text-xs font-medium text-accent hover:underline disabled:opacity-40" disabled={!count} onClick={onClear}>Clear all</button>
            <Button size="sm" variant="accent" onClick={() => setOpen(false)}>Done</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function FilterColumn<V extends string>({ title, options, value, onPick }: { title: string; options: [V, string][]; value: V; onPick: (v: V) => void }) {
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

function StatCard({ icon: Icon, label, value, tone }: { icon: typeof TrendingUp; label: string; value: string; tone: string }) {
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
// ─── Create-deal modal ────────────────────────────────────────────
function DealFormModal({
  owners, contacts, title, onClose, onSaved,
}: {
  owners: OwnerOption[]; contacts: SourceRow[]; title: string; onClose: () => void; onSaved: () => Promise<void>;
}) {
  const [form, setForm] = React.useState({
    title: "", contact_id: "", owner_id: "", source: "", referral_source: "", estimated_value: "", estimated_low_value: "", estimated_high_value: "",
    target_start_date: "", next_action: "", next_action_due: "", notes: "",
    street_address: "", city: "", state: "", zip: "",
  });
  // New client details, entered inline instead of creating the contact first.
  const [newContact, setNewContact] = React.useState(false);
  const [client, setClient] = React.useState({ first_name: "", last_name: "", email: "", phone: "", company: "" });
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [dupeConfirmed, setDupeConfirmed] = React.useState(false);
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const setClientField = (k: keyof typeof client, v: string) => setClient((c) => ({ ...c, [k]: v }));

  // Only looks while the inline client fields are actually showing.
  const dupe = useDuplicateCheck({
    first: client.first_name, last: client.last_name, email: client.email,
    phone: client.phone, company: client.company,
  }, newContact);

  async function submit() {
    if (!form.title.trim()) { setError("Title is required."); return; }
    if (newContact && !(client.first_name.trim() && client.last_name.trim() && client.email.trim())) {
      setError("A new client needs a first name, last name and email.");
      return;
    }
    setSaving(true); setError(null);

    // Create the contact first so the deal can link to it; the contact then
    // exists under Contacts like any other.
    let contactId = form.contact_id || null;
    if (newContact) {
      const res = await fetch("/api/contacts", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          first_name: client.first_name.trim(),
          last_name: client.last_name.trim(),
          email: client.email.trim(),
          phone: client.phone || null,
          company: client.company || null,
          type: "Lead",
          status: "active",
          confirm_duplicate: dupeConfirmed,
          source: form.source || null,
          address: form.street_address || null,
          city: form.city || null,
          state: form.state || null,
          zip: form.zip || null,
        }),
      });
      if (!res.ok) {
        setSaving(false);
        setError((await res.json().catch(() => ({}))).error || "Couldn't create the contact.");
        return;
      }
      contactId = (await res.json())?.id ?? null;
    }

    const payload = {
      title: form.title,
      contact_id: contactId,
      street_address: form.street_address || null,
      city: form.city || null,
      state: form.state || null,
      zip: form.zip || null,
      owner_id: form.owner_id || null,
      source: form.source || null,
      // Only sent when filled, so deal creation never depends on this column.
      ...(form.source === "referral" && form.referral_source.trim() ? { referral_source: form.referral_source.trim() } : {}),
      estimated_value: form.estimated_value === "" ? null : Number(form.estimated_value),
      // Only sent when filled, so deal creation never depends on these columns.
      ...(form.estimated_low_value !== "" ? { estimated_low_value: Number(form.estimated_low_value) } : {}),
      ...(form.estimated_high_value !== "" ? { estimated_high_value: Number(form.estimated_high_value) } : {}),
      target_start_date: form.target_start_date || null,
      next_action: form.next_action || null,
      next_action_due: form.next_action_due || null,
      notes: form.notes || null,
    };
    const bad = rangeError(form.estimated_low_value === "" ? null : Number(form.estimated_low_value), form.estimated_high_value === "" ? null : Number(form.estimated_high_value));
    if (bad) { setSaving(false); setError(bad); return; }
    const res = await fetch("/api/deals", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    setSaving(false);
    if (!res.ok) { setError((await res.json()).error || "Failed to create deal."); return; }
    await onSaved();
  }

  return (
    <ModalShell title={title} onClose={onClose}>
      <div className="space-y-3">
        <Field label="Deal title *"><Input value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Paradise Valley — Mid Century Modern Remodel" /></Field>
        <div className="space-y-2 rounded-lg border border-border p-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Client</span>
            <label className="flex cursor-pointer items-center gap-2 text-xs">
              <input type="checkbox" checked={newContact} onChange={(e) => { setNewContact(e.target.checked); if (e.target.checked) set("contact_id", ""); }} />
              Add a new client
            </label>
          </div>
          {newContact ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="First name *"><Input value={client.first_name} onChange={(e) => setClientField("first_name", e.target.value)} /></Field>
                <Field label="Last name *"><Input value={client.last_name} onChange={(e) => setClientField("last_name", e.target.value)} /></Field>
                <Field label="Email *"><Input type="email" value={client.email} onChange={(e) => setClientField("email", e.target.value)} /></Field>
                <Field label="Phone"><Input value={client.phone} onChange={(e) => setClientField("phone", e.target.value)} /></Field>
              </div>
              <Field label="Company"><Input value={client.company} onChange={(e) => setClientField("company", e.target.value)} /></Field>
              <DuplicateWarning
                matches={dupe.matches}
                checking={dupe.checking}
                onUse={(m) => {
                  // Link the existing contact instead of making another one.
                  setNewContact(false);
                  set("contact_id", m.id);
                }}
              />
              {dupe.strong && !dupe.blocking && (
                <label className="flex items-start gap-2 text-[11px]">
                  <input type="checkbox" className="mt-0.5" checked={dupeConfirmed} onChange={(e) => setDupeConfirmed(e.target.checked)} />
                  <span>I&apos;ve checked — this is a different person.</span>
                </label>
              )}
              <p className="text-[11px] text-muted-foreground">Saved to Contacts and linked to this deal. You can edit it there afterwards.</p>
            </>
          ) : (
            <SearchableSelect
              value={form.contact_id}
              onChange={(v) => set("contact_id", v)}
              options={contacts.map((c) => ({ value: c.id, label: c.label, sublabel: c.sub }))}
              placeholder="Search contacts…"
            />
          )}
        </div>
        <div className="space-y-2 rounded-lg border border-border p-3">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Project address</span>
          <AddressAutocomplete
            className="cmi-form-control h-9 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-accent focus:ring-2 focus:ring-ring"
            value={form.street_address}
            onChange={(v) => set("street_address", v)}
            onPick={(a) => setForm((f) => ({ ...f, street_address: a.street, city: a.city || f.city, state: a.state || f.state, zip: a.zip || f.zip }))}
            placeholder="Street address"
          />
          <div className="grid grid-cols-[1fr_5rem_6rem] gap-2">
            <Input aria-label="City" placeholder="City" value={form.city} onChange={(e) => set("city", e.target.value)} />
            <Input aria-label="State" placeholder="State" value={form.state} onChange={(e) => set("state", e.target.value)} />
            <Input aria-label="ZIP" placeholder="ZIP" value={form.zip} onChange={(e) => set("zip", e.target.value)} />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Owner">
            <Select value={form.owner_id} onChange={(e) => set("owner_id", e.target.value)}>
              <option value="">Unassigned</option>
              {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </Select>
          </Field>
          <Field label="Source">
            <Select value={form.source} onChange={(e) => set("source", e.target.value)}>
              <option value="">—</option>
              {DEAL_SOURCES.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
            </Select>
          </Field>
          {form.source === "referral" && (
            <Field label="Referred by">
              <Input list="deal-referrers" value={form.referral_source} onChange={(e) => set("referral_source", e.target.value)} placeholder="Name of the person or company" />
              <datalist id="deal-referrers">{contacts.map((c) => <option key={c.id} value={c.label} />)}</datalist>
            </Field>
          )}
          <Field label="Estimated value"><MoneyInput value={form.estimated_value} onChange={(v) => set("estimated_value", v)} /></Field>
          <Field label="Estimated low"><MoneyInput value={form.estimated_low_value} onChange={(v) => set("estimated_low_value", v)} placeholder="Optional" /></Field>
          <Field label="Estimated high"><MoneyInput value={form.estimated_high_value} onChange={(v) => set("estimated_high_value", v)} placeholder="Optional" /></Field>
          <Field label="Target start date"><Input type="date" value={form.target_start_date} onChange={(e) => set("target_start_date", e.target.value)} /></Field>
          <Field label="Next action"><Input value={form.next_action} onChange={(e) => set("next_action", e.target.value)} placeholder="e.g. Call to schedule site visit" /></Field>
          <Field label="Next action due"><Input type="date" value={form.next_action_due} onChange={(e) => set("next_action_due", e.target.value)} /></Field>
        </div>
        <Field label="Notes"><Textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} className="min-h-[70px]" /></Field>
        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="accent" onClick={submit} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Create Deal</Button>
      </div>
    </ModalShell>
  );
}

// ─── Add-to-Pipeline modal (multi-select from a source) ───────────
function AddToPipelineModal({
  contacts, quotes, submissions, deals, onClose, onAdded,
}: {
  contacts: SourceRow[]; quotes: SourceRow[]; submissions: SourceRow[]; deals: Deal[];
  onClose: () => void; onAdded: () => Promise<void>;
}) {
  const [sourceType, setSourceType] = React.useState<"contact" | "quote" | "contact_submission">("contact");
  const [query, setQuery] = React.useState("");
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [saving, setSaving] = React.useState(false);

  const rows = sourceType === "contact" ? contacts : sourceType === "quote" ? quotes : submissions;
  const alreadyIn = React.useMemo(
    () => new Set(deals.filter((d) => d.source_type === sourceType && d.source_id).map((d) => d.source_id as string)),
    [deals, sourceType],
  );
  const filtered = rows.filter((r) => !query || `${r.label} ${r.sub}`.toLowerCase().includes(query.toLowerCase()));

  function toggle(id: string) {
    setPicked((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }
  function switchSource(t: typeof sourceType) { setSourceType(t); setPicked(new Set()); setQuery(""); }

  async function submit() {
    if (!picked.size) return;
    setSaving(true);
    const res = await fetch("/api/deals/add", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source_type: sourceType, ids: Array.from(picked) }),
    });
    setSaving(false);
    if (res.ok) await onAdded();
  }

  const TABS = [
    { key: "contact" as const, label: "Contacts" },
    { key: "quote" as const, label: "Leads" },
    { key: "contact_submission" as const, label: "Form Submissions" },
  ];

  return (
    <ModalShell title="Add to Pipeline" onClose={onClose} wide>
      <div className="mb-3 flex items-center gap-1 border-b border-border">
        {TABS.map((t) => (
          <button key={t.key} onClick={() => switchSource(t.key)}
            className={cn("border-b-2 px-3 py-2 text-sm font-medium transition", sourceType === t.key ? "border-accent text-accent" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="relative mb-2">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search…" className="pl-8" />
      </div>
      <div className="max-h-[45vh] overflow-auto rounded-lg border border-border">
        {filtered.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">Nothing to show.</p>
        ) : filtered.map((r) => {
          const inPipeline = alreadyIn.has(r.id);
          const checked = picked.has(r.id);
          return (
            <label key={r.id} className={cn("flex items-center gap-3 border-b border-border px-3 py-2 last:border-0", inPipeline ? "opacity-50" : "cursor-pointer hover:bg-muted/40")}>
              <input type="checkbox" disabled={inPipeline} checked={checked} onChange={() => toggle(r.id)} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{r.label}</div>
                {r.sub && <div className="truncate text-[11px] text-muted-foreground">{r.sub}</div>}
              </div>
              {inPipeline && <span className="shrink-0 text-[11px] text-muted-foreground">In pipeline</span>}
            </label>
          );
        })}
      </div>
      <div className="mt-4 flex items-center justify-between">
        <span className="text-sm text-muted-foreground">{picked.size} selected</span>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="accent" onClick={submit} disabled={saving || !picked.size}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />} Add {picked.size || ""} to Pipeline
          </Button>
        </div>
      </div>
    </ModalShell>
  );
}

function ModalShell({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className={cn("max-h-[90vh] w-full overflow-auto rounded-xl bg-card p-5 shadow-xl", wide ? "max-w-2xl" : "max-w-lg")} onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold">{title}</h2>
          <button onClick={onClose} className="grid h-8 w-8 place-items-center rounded-md hover:bg-muted"><X className="h-4 w-4" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
