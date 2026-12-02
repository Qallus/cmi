"use client";

// Slide-outs that take a record off the board: Put on hold (jobs and deals),
// and Move to Long Lead / Not moving forward (jobs go back to Pre-Con).
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { SidePanel } from "@/components/ui/side-panel";
import { LONG_LEAD_REASONS, LOST_REASONS } from "@/lib/pipeline/types";

const words = (v: string) => v.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

/** Send JSON and return the reply, or throw the server's message. */
export async function sendJson<T = Record<string, unknown>>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error((json as { error?: string }).error ?? "Something went wrong."), json);
  return json as T;
}

function Shell({ title, subtitle, onClose, onSubmit, submitLabel, children }: {
  title: string; subtitle: string; onClose: () => void; onSubmit: () => Promise<void>; submitLabel: string; children: React.ReactNode;
}) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  async function go() {
    setBusy(true); setError(null);
    try { await onSubmit(); } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <SidePanel title={title} subtitle={subtitle} onClose={onClose} footer={
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" onClick={onClose}>Cancel</Button>
        <Button size="sm" variant="accent" disabled={busy} onClick={() => void go()}>{busy ? "Saving…" : submitLabel}</Button>
      </div>
    }>
      <div className="space-y-4" onClick={(e) => e.stopPropagation()}>
        {children}
        {error && <div role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</div>}
      </div>
    </SidePanel>
  );
}

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block space-y-1 text-sm"><span className="font-medium">{label}</span>{children}</label>;
}

export function HoldDialog({ name, onClose, onHold }: { name: string; onClose: () => void; onHold: (reason: string, until: string | null) => Promise<void> }) {
  const [reason, setReason] = React.useState("");
  const [until, setUntil] = React.useState("");
  return (
    <Shell title="Put on hold" subtitle={name} submitLabel="Put on hold" onClose={onClose} onSubmit={() => onHold(reason, until || null)}>
      <p className="text-sm text-muted-foreground">It leaves the board and moves to the On Hold page. You can bring it back at any time.</p>
      <Labeled label="Reason"><Textarea value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="Waiting on the permit" /></Labeled>
      <Labeled label="Check back on (optional)"><Input type="date" value={until} onChange={(e) => setUntil(e.target.value)} /></Labeled>
    </Shell>
  );
}

export function ParkDialog({ jobId, name, to, onClose, onDone }: { jobId: string; name: string; to: "long_lead" | "not_moving_forward"; onClose: () => void; onDone: (opportunityId: string) => void }) {
  const long = to === "long_lead";
  const [reason, setReason] = React.useState("");
  const [start, setStart] = React.useState("");
  const [follow, setFollow] = React.useState("");
  return (
    <Shell title={long ? "Move to Long Lead" : "Not moving forward"} subtitle={name} submitLabel={long ? "Move to Long Lead" : "Move it"} onClose={onClose}
      onSubmit={async () => {
        const r = await sendJson<{ opportunityId: string }>(`/api/jobs/${jobId}/park`, "POST", { to, reason, expected_start: start, follow_up: follow });
        onDone(r.opportunityId);
      }}>
      <p className="text-sm text-muted-foreground">This goes back to Pre-Con. The job is archived with its schedules, logs and files, and comes back as it was if you move it to Active again.</p>
      <Labeled label="Reason">
        <Select value={reason} onChange={(e) => setReason(e.target.value)}>
          <option value="">Choose a reason…</option>
          {(long ? LONG_LEAD_REASONS : LOST_REASONS).map((r) => <option key={r} value={r}>{words(r)}</option>)}
        </Select>
      </Labeled>
      {long && (
        <>
          <Labeled label="Expected start date"><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Labeled>
          <Labeled label="Follow up on"><Input type="date" value={follow} onChange={(e) => setFollow(e.target.value)} /></Labeled>
        </>
      )}
    </Shell>
  );
}
