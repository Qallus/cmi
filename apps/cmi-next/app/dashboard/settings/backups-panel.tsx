// Settings → Backups: every nightly backup to the office server.
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { backupConfigured } from "@/lib/backup/run";

type Run = { id: string; kind: string; status: string; started_at: string; finished_at: string | null; files_seen: number; files_copied: number; bytes_copied: number; db_key: string | null; db_bytes: number | null; failures: { what: string; error: string }[]; error: string | null };
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
const mb = (n: number | null) => (n ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB` : "—");
const TONE: Record<string, string> = { ok: "bg-success/15 text-success", partial: "bg-warning/15 text-warning", failed: "bg-destructive/15 text-destructive", running: "bg-muted text-muted-foreground" };
const LABEL: Record<string, string> = { ok: "Done", partial: "Some missed", failed: "Failed", running: "Running" };

export async function BackupsPanel({ flagOn }: { flagOn: boolean }) {
  if (!flagOn) return <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">Turn on <strong>office_backup</strong> in the Features tab to back up every night to the office server.</p>;
  const sb = getSupabaseAdmin();
  const [{ data: runs }, { count }] = await Promise.all([
    sb.from("backup_runs").select("*").neq("kind", "test").order("started_at", { ascending: false }).limit(30),
    sb.from("backup_files").select("name", { count: "exact", head: true }),
  ]);
  const list = (runs ?? []) as Run[];
  const lastGood = list.find((r) => r.status === "ok" || r.status === "partial");
  const late = !lastGood?.finished_at || Date.now() - new Date(lastGood.finished_at).getTime() > 26 * 3600 * 1000;
  return (
    <div className="max-w-4xl space-y-4">
      <div className="rounded-lg border border-border bg-card p-5">
        <h2 className="font-semibold">Nightly backup to the office server</h2>
        <p className="mt-1 text-sm text-muted-foreground">Every night at 2 AM, every new or changed Supabase file and a copy of the database go to the CMI office server, and each copy is checked. Files deleted in the dashboard stay in the backup. Database copies are kept for 30 days, and one a month for a year. Super Admins are alerted when a run fails or doesn&apos;t happen.</p>
        {!backupConfigured() ? <p className="mt-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">The office server isn&apos;t connected: the S3_* settings are missing in Coolify.</p> : null}
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-md border border-border p-3"><div className="text-[11px] uppercase tracking-wide text-muted-foreground">Last good backup</div><div className={`mt-1 font-semibold ${late ? "text-destructive" : ""}`}>{when(lastGood?.finished_at ?? null)}</div></div>
          <div className="rounded-md border border-border p-3"><div className="text-[11px] uppercase tracking-wide text-muted-foreground">Files on the office server</div><div className="mt-1 font-semibold">{(count ?? 0).toLocaleString()}</div></div>
          <div className="rounded-md border border-border p-3"><div className="text-[11px] uppercase tracking-wide text-muted-foreground">Last database copy</div><div className="mt-1 font-semibold">{mb(list.find((r) => r.db_key)?.db_bytes ?? null)}</div></div>
        </div>
      </div>
      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full min-w-[640px] text-sm">
          <thead><tr className="border-b border-border text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground">{["Started", "Result", "Files copied", "Size", "Database", "Problems"].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-border">
            {list.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap px-4 py-3">{when(r.started_at)}</td>
                <td className="px-4 py-3"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TONE[r.status] ?? ""}`}>{LABEL[r.status] ?? r.status}</span></td>
                <td className="px-4 py-3 tabular-nums">{r.files_copied.toLocaleString()} of {r.files_seen.toLocaleString()}</td>
                <td className="px-4 py-3 tabular-nums">{mb(r.bytes_copied)}</td>
                <td className="px-4 py-3">{r.db_key ? mb(r.db_bytes) : r.status === "running" ? "…" : "—"}</td>
                <td className="max-w-xs px-4 py-3 text-xs text-muted-foreground">{r.error ?? (r.failures.length ? r.failures.slice(0, 3).map((f) => `${f.what}: ${f.error}`).join("; ") + (r.failures.length > 3 ? ` and ${r.failures.length - 3} more` : "") : "—")}</td>
              </tr>
            ))}
            {!list.length ? <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">No backups yet. The first one runs tonight at 2 AM.</td></tr> : null}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">To restore a file or the database, see docs/features/office-backup/RESTORE.md.</p>
    </div>
  );
}
