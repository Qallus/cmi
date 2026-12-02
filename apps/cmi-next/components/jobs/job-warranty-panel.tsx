"use client";

// A job's Warranty page (dates, extensions, claims) and Settings → Warranty.
import * as React from "react";
import { Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { confirmAction } from "@/components/ui/confirm-action";
import type { JobWarranty } from "@/lib/jobs/warranty-data";
import { coverageText, formatDay } from "./hold-pages";
import { sendJson } from "./move-dialogs";

const CLAIM_STATUSES = ["submitted", "under_review", "scheduled", "in_progress", "resolved", "closed"];
type Claim = { id: string; request_title: string; request_description: string | null; status: string; submitted_by: string | null; submitted_at: string; resolution_notes: string | null };

export function JobWarrantyPanel({ jobId, initial, canEdit, canTriage }: { jobId: string; initial: JobWarranty; canEdit: boolean; canTriage: boolean }) {
  const [w, setW] = React.useState(initial);
  const [d, setD] = React.useState({ closed_on: initial.closed_on ?? "", warranty_start_date: initial.warranty_start_date ?? "", warranty_months: String(initial.warranty_months ?? initial.default_months) });
  const [ext, setExt] = React.useState({ months: "12", purchased_on: "", note: "" });
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const url = `/api/jobs/${jobId}/coverage`;

  async function run(fn: () => Promise<JobWarranty>, done: string) {
    setBusy(true); setMsg(null);
    try { setW(await fn()); setMsg({ ok: true, text: done }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    setBusy(false);
  }
  async function setClaim(id: string, status: string) {
    try {
      await sendJson(`/api/jobs/${jobId}/warranty`, "PATCH", { requestId: id, status });
      setW((x) => ({ ...x, claims: x.claims.map((c) => (c.id === id ? { ...c, status } : c)) }));
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  }

  if (w.status !== "closed" && w.status !== "warranty") {
    return (
      <div className="space-y-5">
        <div className="rounded-lg border border-border bg-card p-5 text-sm text-muted-foreground">The warranty starts when this job is closed. It will run for {w.default_months} months.</div>
        <Claims claims={w.claims as Claim[]} canTriage={canTriage} onStatus={setClaim} />
      </div>
    );
  }
  const tone = w.coverage.state === "active" ? "success" : w.coverage.state === "expired" ? "default" : "warning";
  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-border bg-card p-5">
        <div className="flex flex-wrap items-center gap-3">
          <Badge tone={tone}>{w.coverage.state === "active" ? "Active" : w.coverage.state === "expired" ? "Expired" : "Needs dates"}</Badge>
          <span className="font-medium">{w.coverage.ends ? `Ends ${formatDay(w.coverage.ends)}` : "Add a start date to set the end date"}</span>
          <span className="text-sm text-muted-foreground">{coverageText(w.coverage)}</span>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="space-y-1 text-sm"><span className="font-medium">Job closed</span><Input type="date" disabled={!canEdit} value={d.closed_on} onChange={(e) => setD({ ...d, closed_on: e.target.value })} /></label>
          <label className="space-y-1 text-sm"><span className="font-medium">Warranty starts</span><Input type="date" disabled={!canEdit} value={d.warranty_start_date} onChange={(e) => setD({ ...d, warranty_start_date: e.target.value })} /></label>
          <label className="space-y-1 text-sm"><span className="font-medium">Length in months</span><Input type="number" min={0} max={600} disabled={!canEdit} value={d.warranty_months} onChange={(e) => setD({ ...d, warranty_months: e.target.value })} /></label>
        </div>
        {canEdit
          ? <Button className="mt-3" size="sm" variant="accent" disabled={busy} onClick={() => void run(() => sendJson<JobWarranty>(url, "PATCH", d), "Warranty saved.")}>Save</Button>
          : <p className="mt-3 text-xs text-muted-foreground">Only a Super Admin can change this.</p>}
        {msg && <p role="status" className={`mt-2 text-sm ${msg.ok ? "text-success" : "text-destructive"}`}>{msg.text}</p>}
      </div>

      <div className="rounded-lg border border-border bg-card p-5">
        <h2 className="font-semibold">Extended warranties</h2>
        {w.extensions.length === 0 && <p className="mt-1 text-sm text-muted-foreground">None.</p>}
        <div className="mt-2 divide-y divide-border">
          {w.extensions.map((e) => (
            <div key={e.id} className="flex items-center gap-3 py-2 text-sm">
              <span className="font-medium">{e.months} months</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{[e.purchased_on ? `Bought ${formatDay(e.purchased_on)}` : null, e.note, e.created_by_name ? `added by ${e.created_by_name}` : null].filter(Boolean).join(" · ")}</span>
              {canEdit && <button type="button" aria-label="Remove extension" disabled={busy} className="rounded p-1 text-muted-foreground hover:text-destructive" onClick={async () => {
                if (await confirmAction({ title: "Remove this extension?", body: `The warranty gets ${e.months} months shorter.`, tone: "danger", confirmLabel: "Remove" })) await run(() => sendJson<JobWarranty>(`${url}?extension=${e.id}`, "DELETE"), "Extension removed.");
              }}><Trash2 className="h-4 w-4" /></button>}
            </div>
          ))}
        </div>
        {canEdit && (
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="w-24 space-y-1 text-xs"><span>Months</span><Input type="number" min={1} max={600} value={ext.months} onChange={(e) => setExt({ ...ext, months: e.target.value })} /></label>
            <label className="w-44 space-y-1 text-xs"><span>Bought on</span><Input type="date" value={ext.purchased_on} onChange={(e) => setExt({ ...ext, purchased_on: e.target.value })} /></label>
            <label className="min-w-40 flex-1 space-y-1 text-xs"><span>Note</span><Input value={ext.note} maxLength={500} onChange={(e) => setExt({ ...ext, note: e.target.value })} /></label>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(async () => { const r = await sendJson<JobWarranty>(url, "POST", ext); setExt({ months: "12", purchased_on: "", note: "" }); return r; }, "Extension added.")}>Add extension</Button>
          </div>
        )}
      </div>
      <Claims claims={w.claims as Claim[]} canTriage={canTriage} onStatus={setClaim} />
    </div>
  );
}

function Claims({ claims, canTriage, onStatus }: { claims: Claim[]; canTriage: boolean; onStatus: (id: string, status: string) => Promise<void> }) {
  return (
    <div className="rounded-lg border border-border bg-card p-5">
      <h2 className="font-semibold">Claims</h2>
      {claims.length === 0 && <p className="mt-1 text-sm text-muted-foreground">No claims on this job.</p>}
      <div className="mt-2 divide-y divide-border">
        {claims.map((c) => (
          <div key={c.id} className="flex flex-wrap items-start gap-3 py-3 text-sm">
            <div className="min-w-0 flex-1 basis-56">
              <div className="font-medium">{c.request_title}</div>
              {c.request_description && <p className="whitespace-pre-wrap text-muted-foreground">{c.request_description}</p>}
              <div className="text-xs text-muted-foreground">{[c.submitted_by, formatDay(c.submitted_at)].filter(Boolean).join(" · ")}</div>
            </div>
            {canTriage
              ? <div className="w-40"><Select value={c.status} aria-label="Claim status" onChange={(e) => void onStatus(c.id, e.target.value)}>{[...new Set([...CLAIM_STATUSES, c.status])].map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}</Select></div>
              : <Badge>{c.status.replace(/_/g, " ")}</Badge>}
          </div>
        ))}
      </div>
      {claims.length > 0 && canTriage && <p className="mt-2 text-xs text-muted-foreground">The client is told when a claim&apos;s status changes.</p>}
    </div>
  );
}

export function WarrantySettingsPanel({ flagOn, initial, canEdit }: { flagOn: boolean; initial: { default_months: number; updated_by_name: string | null; updated_at: string } | null; canEdit: boolean }) {
  const [months, setMonths] = React.useState(String(initial?.default_months ?? 24));
  const [note, setNote] = React.useState<string | null>(initial?.updated_by_name ? `Last changed by ${initial.updated_by_name}, ${formatDay(initial.updated_at)}.` : null);
  const [busy, setBusy] = React.useState(false);
  if (!flagOn) return <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">Turn on <strong>job_lifecycle</strong> in the Features tab to use warranties.</p>;
  return (
    <div className="max-w-xl rounded-lg border border-border bg-card p-5">
      <h2 className="font-semibold">Standard warranty</h2>
      <p className="mt-1 text-sm text-muted-foreground">New warranties start the day a job is closed and run this long. A change only affects jobs closed afterward.</p>
      <div className="mt-3 flex items-end gap-2">
        <label className="w-32 space-y-1 text-sm"><span>Months</span><Input type="number" min={1} max={600} disabled={!canEdit} value={months} onChange={(e) => setMonths(e.target.value)} /></label>
        {canEdit && <Button size="sm" variant="accent" disabled={busy} onClick={async () => {
          setBusy(true);
          try { await sendJson("/api/settings/warranty", "PATCH", { default_months: months }); setNote("Saved."); } catch (e) { setNote((e as Error).message); }
          setBusy(false);
        }}>Save</Button>}
      </div>
      {note && <p role="status" className="mt-2 text-xs text-muted-foreground">{note}</p>}
      {!canEdit && <p className="mt-2 text-xs text-muted-foreground">Only a Super Admin can change this.</p>}
    </div>
  );
}
