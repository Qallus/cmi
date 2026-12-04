// Nightly office backup, for Claude and Bolt. Admins and Super Admins can see
// how backups are doing; only Super Admins can start one. Starting a backup
// only copies Supabase files and the database to the office server; nothing in
// Supabase changes, so it runs straight away (no cmi_confirm).
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { isFeatureEnabled } from "@/lib/flags";
import { backupConfigured, listStorageObjects, runBackup, startRun } from "@/lib/backup/run";
import { BACKUP_FLAG, BACKUP_ROOT, MISSED_AFTER_MS, runIsStale } from "@/lib/backup/rules";
import type { McpCaller } from "./auth";
import type { McpTool } from "./tools";

const obj = (properties: Record<string, unknown> = {}, required: string[] = []) => ({ type: "object", properties, required });
const sb = () => getSupabaseAdmin();
const isAdmin = (c: McpCaller) => ["super_admin", "admin"].includes(c.ctx.role);
const isSuperAdmin = (c: McpCaller) => c.ctx.role === "super_admin";
const az = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("en-US", { timeZone: "America/Phoenix" }) : null);
const mb = (bytes: number | null | undefined) => (bytes == null ? null : `${(Number(bytes) / 1_048_576).toFixed(1)} MB`);

const WHERE = {
  server: "Garage (S3-compatible storage) on the CMI office server, in the bucket named by S3_BUCKET in Coolify.",
  folders: {
    files: `${BACKUP_ROOT}/files/<supabase bucket>/<file path>: the latest copy of every Supabase file. Files deleted in the dashboard stay here.`,
    replaced: `${BACKUP_ROOT}/replaced/<YYYY-MM-DD>/<supabase bucket>/<file path>: the earlier version of a file that changed, kept from the day it was replaced.`,
    database: `${BACKUP_ROOT}/database/<YYYY-MM-DD>.jsonl.gz: the database copy for that day (gzipped JSON lines, one table after another). The newest 30 days are kept, plus one a month for a year.`,
  },
  how_to_open: "Garage stores data in its own format, so the files can't be browsed as ordinary folders on the server's disk. Open them with an S3 app (for example Cyberduck or WinSCP, using the S3_* access key) or the Garage web UI. Restore steps: docs/features/office-backup/RESTORE.md.",
};

async function status() {
  const [flagOn, runs, onServer, latestGood, storage, lastFile] = await Promise.all([
    isFeatureEnabled(BACKUP_FLAG),
    sb().from("backup_runs").select("*").neq("kind", "test").order("started_at", { ascending: false }).limit(5),
    sb().from("backup_files").select("name", { count: "exact", head: true }),
    sb().from("backup_runs").select("finished_at, db_key").in("status", ["ok", "partial"]).neq("kind", "test").order("finished_at", { ascending: false }).limit(1).maybeSingle(),
    listStorageObjects().catch(() => null),
    sb().from("backup_files").select("backed_up_at").order("backed_up_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const list = (runs.data ?? []) as Record<string, unknown>[];
  const running = list.find((r) => r.status === "running");
  const totalFiles = storage ? storage.length : null;
  const last = (latestGood.data?.finished_at as string | undefined) ?? null;
  return {
    switched_on: flagOn,
    office_server_connected: backupConfigured(),
    schedule: "Every night at 2 AM Arizona time (Coolify task 'backup', 0 9 * * * UTC). A 6 AM check alerts Super Admins if none finished.",
    last_good_backup: az(last),
    up_to_date: !!last && Date.now() - new Date(last).getTime() < MISSED_AFTER_MS,
    files_on_office_server: onServer.count ?? 0,
    files_in_supabase: totalFiles,
    running_now: running
      ? {
          started: az(running.started_at as string), files_on_server: onServer.count ?? 0, of: totalFiles,
          last_file_copied: az(lastFile.data?.backed_up_at as string | undefined),
          stopped: runIsStale(running.started_at as string, (lastFile.data?.backed_up_at as string | undefined) ?? null),
          note: "Copies continue in the background. If stopped is true (nothing copied for 30 minutes, usually a redeploy), the next run, nightly or cmi_backup_run, marks it stopped and carries on where it left off.",
        }
      : null,
    recent_runs: list.map((r) => ({
      kind: r.kind, result: r.status, started: az(r.started_at as string), finished: az(r.finished_at as string | null),
      files_checked: r.files_seen, files_copied: r.files_copied, size: mb(r.bytes_copied as number),
      database_copy: r.db_key ?? null, database_size: mb(r.db_bytes as number | null),
      problems: Array.isArray(r.failures) ? (r.failures as unknown[]).length : 0, error: r.error ?? null,
    })),
    where_backups_are: WHERE,
    dashboard: "Settings → Backups (to the right of Credentials).",
  };
}

export function backupTools(): McpTool[] {
  return [
    {
      name: "cmi_backup_status",
      title: "Backup status",
      description: "How the nightly office backup is doing: whether it's on, the last good backup, whether one is running and how far it's got, the last few runs (files copied, size, database copy, problems), and where the backups live on the office server. Admins and Super Admins.",
      risk: "read",
      inputSchema: () => obj(),
      available: isAdmin,
      run: async () => ({ result: await status() }),
    },
    {
      name: "cmi_backup_run",
      title: "Start a backup now",
      description: "Start a backup to the office server now, the same as the nightly one: new or changed Supabase files plus a database copy. Returns at once; the copy carries on in the background (the first full run can take a while). Check progress with cmi_backup_status. Refused when backups are switched off, the office server isn't connected, or one is already running. Super Admins only.",
      risk: "write",
      inputSchema: () => obj(),
      available: isSuperAdmin,
      run: async (_a, c) => {
        if (!(await isFeatureEnabled(BACKUP_FLAG))) throw new Error("Backups are switched off (Settings → Features → office_backup).");
        if (!backupConfigured()) throw new Error("The office server isn't connected (S3_* settings in Coolify).");
        const id = await startRun({ kind: "manual" });
        if (!id) return { result: { started: false, message: "A backup is already running. Check it with cmi_backup_status." } };
        void runBackup(id, { kind: "manual" }).catch((e) => console.error("[backup] manual run", e));
        return { result: { started: true, run_id: id, requested_by: c.ctx.displayName, message: "Backup started. It carries on in the background; ask for the backup status to follow it." } };
      },
    },
  ];
}
