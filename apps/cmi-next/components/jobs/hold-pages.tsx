"use client";

// The On Hold pages (Jobs and Pipeline) and the Warranty pages.
import * as React from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import type { JobListRow } from "@/lib/jobs/data";
import type { WarrantyRow } from "@/lib/jobs/warranty-data";
import type { WarrantyState } from "@/lib/jobs/warranty";
import { PageTabs, RecordList, optionsFrom, type RecordRow } from "./record-list";
import { sendJson } from "./move-dialogs";

export function formatDay(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export type JobTabCounts = { jobs: number; hold: number; warranty: number };
export function JobTabs({ active, counts }: { active: "jobs" | "hold" | "warranty"; counts: JobTabCounts }) {
  return <PageTabs active={active} tabs={[
    { key: "jobs", label: "Jobs", href: "/dashboard/jobs", count: counts.jobs },
    { key: "hold", label: "On Hold", href: "/dashboard/jobs/on-hold", count: counts.hold },
    { key: "warranty", label: "Warranty", href: "/dashboard/jobs/warranty", count: counts.warranty },
  ]} />;
}
export function PipelineTabs({ active, hold }: { active: "pipeline" | "hold"; hold: number }) {
  return <PageTabs active={active} tabs={[
    { key: "pipeline", label: "Pipeline", href: "/dashboard/pipeline" },
    { key: "hold", label: "On Hold", href: "/dashboard/pipeline/on-hold", count: hold },
  ]} />;
}

/** Bring back to where it was, or pick another place. */
function BringBack({ options, from, onGo }: { options: { value: string; label: string }[]; from: string | null; onGo: (to: string) => Promise<void> }) {
  const start = options.some((o) => o.value === from) ? from! : options[0]?.value ?? "";
  const [to, setTo] = React.useState(start);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  async function go() {
    setBusy(true); setError(null);
    try { await onGo(to); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  return (
    <div>
      <div className="flex items-center gap-2">
        <div className="w-44"><Select value={to} onChange={(e) => setTo(e.target.value)} aria-label="Bring back to">{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></div>
        <Button size="sm" variant="accent" disabled={busy} onClick={() => void go()}>{busy ? "Moving…" : "Bring back"}</Button>
      </div>
      {error && <p role="alert" className="mt-1 max-w-64 text-xs text-destructive">{error}</p>}
    </div>
  );
}

const WHEN = [{ value: "due", label: "Due now" }, { value: "later", label: "Later" }, { value: "none", label: "No date" }];
const when = (until: string | null | undefined, today: string) => (!until ? "none" : until <= today ? "due" : "later");

export function JobsOnHold({ rows, counts, statuses, canWrite, today }: { rows: JobListRow[]; counts: JobTabCounts; statuses: { value: string; label: string }[]; canWrite: boolean; today: string }) {
  const router = useRouter();
  const label = (s: string | null | undefined) => statuses.find((o) => o.value === s)?.label ?? "—";
  const list: RecordRow[] = rows.map((j) => ({
    id: j.id, href: `/dashboard/jobs/${j.id}/summary`, title: j.job_name, number: j.job_number,
    facts: [
      { label: "Reason", value: j.on_hold_reason ?? "—" },
      { label: "Was in", value: label(j.on_hold_from) },
      { label: "On hold since", value: formatDay(j.on_hold_at) },
      { label: "Check back", value: formatDay(j.on_hold_until) },
      { label: "PM", value: j.project_managers.join(", ") || "—" },
    ],
    search: [j.job_name, j.job_number, j.full_address, j.on_hold_reason, ...j.clients.map((c) => c.name), ...j.project_managers].filter(Boolean).join(" "),
    tags: { reason: j.on_hold_reason ?? null, pm: j.project_managers, type: j.type_name, when: when(j.on_hold_until, today) },
    action: canWrite ? <BringBack options={statuses} from={j.on_hold_from ?? "active_project"} onGo={async (status) => { await sendJson(`/api/jobs/${j.id}/bring-back`, "POST", { status }); router.refresh(); }} /> : undefined,
  }));
  return <RecordList eyebrow="Project Management" title="Jobs on hold" noun="job" blurb="Paused jobs. Bring one back at any time." tabs={<JobTabs active="hold" counts={counts} />} rows={list}
    filters={[
      { key: "reason", label: "Reason", options: optionsFrom(rows.map((j) => j.on_hold_reason)) },
      { key: "pm", label: "PM", options: optionsFrom(rows.flatMap((j) => j.project_managers)) },
      { key: "type", label: "Type", options: optionsFrom(rows.map((j) => j.type_name)) },
      { key: "when", label: "Check back", options: WHEN },
    ]}
    empty="No jobs are on hold. To pause one, open it and choose Job Info → Put on hold." />;
}

export type HeldDeal = { id: string; title: string; job_number: string | null; reason: string | null; from: string | null; since: string | null; until: string | null; owner: string | null; job_type: string | null; value: string };
export function DealsOnHold({ rows, stages, canWrite, today }: { rows: HeldDeal[]; stages: { value: string; label: string }[]; canWrite: boolean; today: string }) {
  const router = useRouter();
  const list: RecordRow[] = rows.map((d) => ({
    id: d.id, href: `/dashboard/pipeline/${d.id}`, title: d.title, number: d.job_number,
    facts: [
      { label: "Reason", value: d.reason ?? "—" },
      { label: "Was in", value: stages.find((s) => s.value === d.from)?.label ?? "—" },
      { label: "On hold since", value: formatDay(d.since) },
      { label: "Check back", value: formatDay(d.until) },
      { label: "Owner", value: d.owner ?? "Unassigned" },
      { label: "Value", value: d.value },
    ],
    search: [d.title, d.job_number, d.reason, d.owner, d.job_type].filter(Boolean).join(" "),
    tags: { reason: d.reason, owner: d.owner, type: d.job_type, when: when(d.until, today) },
    action: canWrite ? <BringBack options={stages} from={d.from} onGo={async (stage) => { await sendJson(`/api/deals/${d.id}/hold?stage=${stage}`, "DELETE"); router.refresh(); }} /> : undefined,
  }));
  return <RecordList eyebrow="CRM" title="Pipeline on hold" noun="deal" blurb="Paused deals. Bring one back at any time." tabs={<PipelineTabs active="hold" hold={rows.length} />} rows={list}
    filters={[
      { key: "reason", label: "Reason", options: optionsFrom(rows.map((d) => d.reason)) },
      { key: "owner", label: "Owner", options: optionsFrom(rows.map((d) => d.owner)) },
      { key: "type", label: "Type", options: optionsFrom(rows.map((d) => d.job_type)) },
      { key: "when", label: "Check back", options: WHEN },
    ]}
    empty="No deals are on hold. To pause one, use Put on hold in its ⋯ menu." />;
}

const STATE_LABEL: Record<WarrantyState, string> = { active: "Active Warranty", expired: "Expired Warranty", needs_dates: "Needs dates" };
const STATE_BLURB: Record<WarrantyState, string> = {
  active: "Closed jobs still under warranty.",
  expired: "Closed jobs whose warranty has ended.",
  needs_dates: "Closed jobs with no warranty start date. A Super Admin can add it on the job's Warranty page.",
};

export function coverageText(c: { state: WarrantyState; daysLeft: number | null }): string {
  if (c.state === "needs_dates" || c.daysLeft === null) return "No dates";
  if (c.state === "expired") return `Ended ${-c.daysLeft} day${c.daysLeft === -1 ? "" : "s"} ago`;
  return c.daysLeft === 0 ? "Last day" : `${c.daysLeft} day${c.daysLeft === 1 ? "" : "s"} left`;
}

export function WarrantyPages({ rows, counts, state }: { rows: WarrantyRow[]; counts: JobTabCounts; state: WarrantyState }) {
  const mine = rows.filter((r) => r.coverage.state === state);
  const list: RecordRow[] = mine.map((j) => ({
    id: j.id, href: `/dashboard/jobs/${j.id}/warranty`, title: j.job_name, number: j.job_number,
    badge: j.open_claims ? <Badge tone="warning">{j.open_claims} open claim{j.open_claims === 1 ? "" : "s"}</Badge> : undefined,
    facts: [
      { label: "Client", value: j.clients.map((c) => c.name).join(", ") || "—" },
      { label: "Closed", value: formatDay(j.closed_on) },
      { label: "Warranty ends", value: formatDay(j.coverage.ends) },
      { label: "Time left", value: coverageText(j.coverage) },
      { label: "Extended", value: j.extension_months ? `${j.extension_months} months` : "No" },
    ],
    search: [j.job_name, j.job_number, j.full_address, ...j.clients.map((c) => c.name), ...j.project_managers].filter(Boolean).join(" "),
    tags: { claims: j.open_claims ? "yes" : "no", pm: j.project_managers, type: j.type_name, ext: j.extension_months ? "yes" : "no" },
  }));
  const yesNo = [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }];
  return <RecordList eyebrow="Project Management" title={STATE_LABEL[state]} noun="job" blurb={STATE_BLURB[state]} tabs={<JobTabs active="warranty" counts={counts} />}
    subTabs={<PageTabs active={state} tabs={(Object.keys(STATE_LABEL) as WarrantyState[]).map((s) => ({ key: s, label: STATE_LABEL[s], href: `/dashboard/jobs/warranty?show=${s}`, count: rows.filter((r) => r.coverage.state === s).length }))} />}
    rows={list}
    filters={[
      { key: "claims", label: "Open claims", options: yesNo },
      { key: "ext", label: "Extended", options: yesNo },
      { key: "pm", label: "PM", options: optionsFrom(mine.flatMap((j) => j.project_managers)) },
      { key: "type", label: "Type", options: optionsFrom(mine.map((j) => j.type_name)) },
    ]}
    empty="No jobs here." />;
}
