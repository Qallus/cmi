"use client";

// Settings → Backups: Back up now, live progress, where the backups are, the
// schedule and what's included, and every run. Super Admins change things;
// Admins can look.
import * as React from "react";
import { HardDrive, Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { BackupOverview, BackupRun } from "@/lib/backup/status";
import { DAY_NAMES } from "@/lib/backup/rules";

type Area = { bucket: string; files: number; bytes: number };
type Overview = BackupOverview & { areas?: Area[] };

const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
const size = (n: number | null | undefined) => (n == null ? "—" : n === 0 ? "0 KB" : n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : n < 1e9 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB` : `${(n / 1e9).toFixed(2)} GB`);
// Server clock minus this computer's clock, set on each load.
let skew = 0;
const ago = (iso: string | null | undefined) => {
  if (!iso) return "";
  const s = Math.max(0, Math.round((Date.now() + skew - new Date(iso).getTime()) / 1000));
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : when(iso);
};
const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? "AM" : "PM"}`;
const TONE: Record<string, string> = { ok: "bg-success/15 text-success", partial: "bg-warning/15 text-warning", failed: "bg-destructive/15 text-destructive", running: "bg-accent/15 text-accent" };
const LABEL: Record<string, string> = { ok: "Done", partial: "Some missed", failed: "Failed", running: "Running" };
const PHASE: Record<string, string> = { listing: "Listing Supabase files…", files: "Copying files", database: "Copying the database", done: "Finishing" };

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: string }) {
  return (
    <div className="rounded-md border border-border p-3">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={`mt-1 font-semibold ${tone ?? ""}`}>{value}</div>
    </div>
  );
}

function Toggle({ on, onChange, disabled, label }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${on ? "bg-accent" : "bg-muted"} ${disabled ? "opacity-60" : ""}`}>
      <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${on ? "translate-x-5" : "translate-x-0.5"}`} />
    </button>
  );
}

function Progress({ run }: { run: BackupRun }) {
  const total = run.files_total ?? 0;
  const nothingNew = run.phase !== "listing" && run.files_total === 0;
  const pct = total ? Math.min(100, Math.round((run.files_copied / total) * 100)) : run.phase === "database" ? 100 : 0;
  return (
    <div className="rounded-lg border border-accent/40 bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold"><Loader2 className="h-4 w-4 animate-spin text-accent" /> Backing up now</h3>
        <span className="text-xs text-muted-foreground">Started {when(run.started_at)} by {run.started_by ?? (run.kind === "manual" ? "someone" : "the schedule")} · updated {ago(run.progress_at ?? run.started_at)}</span>
      </div>
      <div className="mt-3 text-sm font-medium">{PHASE[run.phase ?? "listing"] ?? "Working"}</div>
      <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} /></div>
      <div className="mt-2 grid gap-3 text-sm sm:grid-cols-3">
        <div><span className="text-muted-foreground">Files: </span>{nothingNew ? <span>no new or changed files</span> : <><span className="tabular-nums">{run.files_copied.toLocaleString()} of {total.toLocaleString()}</span> <span className="text-muted-foreground">({pct}%)</span></>}</div>
        <div><span className="text-muted-foreground">Size: </span><span className="tabular-nums">{nothingNew ? "—" : `${size(run.bytes_copied)} of ${size(run.bytes_total)}`}</span></div>
        <div><span className="text-muted-foreground">Already backed up, skipped: </span><span className="tabular-nums">{Math.max(0, (run.files_seen ?? 0) - total).toLocaleString()}</span></div>
      </div>
      {run.current_path ? <p className="mt-3 break-all rounded-md bg-muted px-3 py-2 font-mono text-xs">Last copied to: {run.current_path}</p> : null}
      <p className="mt-2 text-xs text-muted-foreground">You can leave this page; the backup keeps going. Don&apos;t redeploy the site until it says Done, or it stops (the next run picks up where it left off).</p>
    </div>
  );
}

export function BackupsClient({ initial, canManage }: { initial: Overview; canManage: boolean }) {
  const [data, setData] = React.useState<Overview>(initial);
  const [areas, setAreas] = React.useState<Area[] | null>(null);
  const [busy, setBusy] = React.useState<"" | "now" | "save">("");
  const [msg, setMsg] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [form, setForm] = React.useState(initial.settings);
  const dirty = JSON.stringify(form) !== JSON.stringify({ ...data.settings, updated_at: form.updated_at });

  const load = React.useCallback(async (withAreas = false) => {
    const r = await fetch(`/api/backup/status${withAreas ? "?areas=1" : ""}`, { cache: "no-store" });
    if (!r.ok) return;
    const j = (await r.json()) as Overview;
    skew = new Date(j.now).getTime() - Date.now();
    setData(j);
    if (j.areas) setAreas(j.areas);
  }, []);

  // Every 3 seconds while a backup runs, otherwise every 30.
  const running = data.running;
  React.useEffect(() => {
    const t = setInterval(() => void load(), running ? 3000 : 30000);
    return () => clearInterval(t);
  }, [running, load]);
  React.useEffect(() => { void load(true); }, [load]);

  async function backupNow() {
    setBusy("now"); setMsg(null);
    const r = await fetch("/api/backup/now", { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    setMsg(r.ok ? { tone: "ok", text: "Backup started. Progress shows below." } : { tone: "err", text: j.error ?? "Couldn't start the backup." });
    await load();
  }

  async function save() {
    setBusy("save"); setMsg(null);
    const r = await fetch("/api/backup/settings", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ run_hour: form.run_hour, days: form.days, include_database: form.include_database, excluded_buckets: form.excluded_buckets }) });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) return setMsg({ tone: "err", text: j.error ?? "Couldn't save." });
    setMsg({ tone: "ok", text: `Saved. Backups run ${j.schedule}.` });
    await load();
    setForm((f) => ({ ...f, ...j.settings }));
  }

  const lastDb = data.lastDatabase;
  const offAreas = new Set(form.excluded_buckets);

  return (
    <div className="max-w-5xl space-y-4">
      <div className="rounded-lg border border-border bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">Backups to the office server</h2>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">Runs {data.schedule} (Arizona time). Every new or changed Supabase file and a copy of the database go to the CMI office server, and each copy is checked. Files deleted in the dashboard stay in the backup. Database copies are kept for 30 days, and one a month for a year. Super Admins are alerted when a run fails or doesn&apos;t happen.</p>
          </div>
          {canManage ? (
            <Button onClick={backupNow} disabled={!!busy || !!running || !data.configured}>
              {busy === "now" ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Play className="mr-1.5 h-4 w-4" />}
              {running ? "Backing up…" : "Back up now"}
            </Button>
          ) : null}
        </div>
        {!data.configured ? <p className="mt-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">The office server isn&apos;t connected: the S3_* settings are missing in Coolify.</p> : null}
        {msg ? <p className={`mt-3 rounded-md px-3 py-2 text-sm ${msg.tone === "ok" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}>{msg.text}</p> : null}
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <Stat label="Last good backup" value={when(data.lastGood)} tone={data.missed ? "text-destructive" : undefined} />
          <Stat label="Files on the office server" value={data.filesOnServer.toLocaleString()} />
          <Stat label="Last database copy" value={lastDb ? `${size(lastDb.db_bytes)} · ${when(lastDb.finished_at)}` : "—"} />
          <Stat label="Schedule" value={data.schedule} />
        </div>
      </div>

      {running ? <Progress run={running} /> : null}
      {data.runs.some((r) => r.stopped) ? (
        <p className="rounded-md bg-warning/10 px-3 py-2 text-sm text-warning">A backup stopped before finishing (nothing copied for 30 minutes, usually a redeploy). The next backup marks it stopped and carries on where it left off; press Back up now to do that now.</p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-border bg-card p-5">
          <h3 className="flex items-center gap-2 font-semibold"><HardDrive className="h-4 w-4" /> Where the backups are</h3>
          <p className="mt-1 text-sm text-muted-foreground">In Garage on the office server{data.bucket ? <>, bucket <code className="rounded bg-muted px-1">{data.bucket}</code></> : null}, folder <code className="rounded bg-muted px-1">{data.location.folder}</code>. Garage keeps them in its own format, so open them with an S3 app (Cyberduck or WinSCP) rather than the server&apos;s folders.</p>
          <ul className="mt-3 space-y-1.5 text-sm">
            <li><span className="font-medium">Files:</span> <code className="break-all text-xs">{data.location.files}</code></li>
            <li><span className="font-medium">Earlier versions:</span> <code className="break-all text-xs">{data.location.replaced}</code></li>
            <li><span className="font-medium">Database:</span> <code className="break-all text-xs">{data.location.database}</code></li>
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">Step-by-step: docs/features/office-backup/RESTORE.md.</p>
        </div>

        <div className="rounded-lg border border-border bg-card p-5">
          <h3 className="font-semibold">Schedule and what to back up</h3>
          {!canManage ? <p className="mt-1 text-xs text-muted-foreground">Only a Super Admin can change these.</p> : null}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <label htmlFor="backup-hour" className="text-muted-foreground">Time</label>
            <select id="backup-hour" disabled={!canManage} value={form.run_hour} onChange={(e) => setForm({ ...form, run_hour: Number(e.target.value) })} className="h-9 rounded-md border border-border bg-background px-2">
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
            <span className="text-xs text-muted-foreground">Arizona time</span>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {DAY_NAMES.map((d, i) => {
              const on = form.days.includes(i);
              return (
                <button key={d} type="button" disabled={!canManage} aria-pressed={on}
                  onClick={() => setForm({ ...form, days: on ? form.days.filter((x) => x !== i) : [...form.days, i].sort() })}
                  className={`h-8 rounded-md border px-2.5 text-xs font-medium ${on ? "border-accent bg-accent/15 text-accent" : "border-border text-muted-foreground"}`}>{d}</button>
              );
            })}
          </div>
          <div className="mt-4 divide-y divide-border rounded-md border border-border">
            <div className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <div><div className="font-medium">Database</div><div className="text-xs text-muted-foreground">Every table, plus the sign-in list</div></div>
              <Toggle label="Back up the database" on={form.include_database} disabled={!canManage} onChange={(v) => setForm({ ...form, include_database: v })} />
            </div>
            {(areas ?? []).map((a) => (
              <div key={a.bucket} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <div><div className="font-medium">{a.bucket}</div><div className="text-xs text-muted-foreground">{a.files.toLocaleString()} {a.files === 1 ? "file" : "files"} · {size(a.bytes)}</div></div>
                <Toggle label={`Back up ${a.bucket}`} on={!offAreas.has(a.bucket)} disabled={!canManage}
                  onChange={(v) => setForm({ ...form, excluded_buckets: v ? form.excluded_buckets.filter((b) => b !== a.bucket) : [...form.excluded_buckets, a.bucket] })} />
              </div>
            ))}
            {areas === null ? <div className="px-3 py-2 text-xs text-muted-foreground">Loading storage areas…</div> : null}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Switching an area off stops new copies of it; copies already on the office server stay. Everything is on unless a Super Admin turns it off.</p>
          {canManage ? (
            <div className="mt-3 flex items-center gap-2">
              <Button size="sm" onClick={save} disabled={!dirty || !!busy || !form.days.length}>{busy === "save" ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}Save</Button>
              {dirty ? <Button size="sm" variant="ghost" onClick={() => setForm(data.settings)}>Undo changes</Button> : null}
              {!form.days.length ? <span className="text-xs text-destructive">Pick at least one day.</span> : null}
            </div>
          ) : null}
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full min-w-[760px] text-sm">
          <thead><tr className="border-b border-border text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">{["Started", "By", "Result", "Files copied", "Size", "Database", "Problems"].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-border">
            {data.runs.map((r) => {
              const status = r.stopped ? "failed" : r.status;
              return (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-4 py-3">{when(r.started_at)}</td>
                  <td className="px-4 py-3 text-muted-foreground">{r.started_by ?? (r.kind === "manual" ? "—" : "Schedule")}</td>
                  <td className="px-4 py-3"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TONE[status] ?? ""}`}>{r.stopped ? "Stopped" : LABEL[r.status] ?? r.status}</span></td>
                  <td className="px-4 py-3 tabular-nums">{r.files_total === 0 && r.status !== "running" ? <span className="text-muted-foreground">Nothing new</span> : `${r.files_copied.toLocaleString()} of ${(r.files_total ?? r.files_seen).toLocaleString()}`}</td>
                  <td className="px-4 py-3 tabular-nums">{r.bytes_copied ? size(r.bytes_copied) : "—"}</td>
                  <td className="px-4 py-3">{r.db_key ? size(r.db_bytes) : r.status === "running" && !r.stopped ? "…" : "—"}</td>
                  <td className="max-w-xs px-4 py-3 text-xs text-muted-foreground">{r.error ?? (r.failures.length ? r.failures.slice(0, 3).map((f) => `${f.what}: ${f.error}`).join("; ") + (r.failures.length > 3 ? ` and ${r.failures.length - 3} more` : "") : "—")}</td>
                </tr>
              );
            })}
            {!data.runs.length ? <tr><td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">No backups yet.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
