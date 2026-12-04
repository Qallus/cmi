// How backups are doing, for Settings → Backups, Claude and Bolt. Server only.
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { isFeatureEnabled } from "@/lib/flags";
import { backupConfigured, getBackupSettings } from "./run";
import { BACKUP_FLAG, BACKUP_ROOT, backupMissed, describeSchedule, runIsStale } from "./rules";

export type BackupRun = {
  id: string; kind: string; status: string; started_at: string; finished_at: string | null; started_by: string | null;
  phase: string | null; files_seen: number; files_total: number | null; files_copied: number; bytes_copied: number; bytes_total: number | null;
  current_path: string | null; progress_at: string | null;
  db_key: string | null; db_bytes: number | null; failures: { what: string; error: string }[]; error: string | null;
  stopped?: boolean;
};

export const BACKUP_LOCATION = {
  folder: `${BACKUP_ROOT}/`,
  files: `${BACKUP_ROOT}/files/<storage area>/<file path>`,
  replaced: `${BACKUP_ROOT}/replaced/<YYYY-MM-DD>/<storage area>/<file path>`,
  database: `${BACKUP_ROOT}/database/<YYYY-MM-DD>.jsonl.gz`,
};

export async function backupOverview() {
  const sb = getSupabaseAdmin();
  const [flagOn, settings, runsRes, onServer, lastFile] = await Promise.all([
    isFeatureEnabled(BACKUP_FLAG),
    getBackupSettings(),
    sb.from("backup_runs").select("*").neq("kind", "test").order("started_at", { ascending: false }).limit(30),
    sb.from("backup_files").select("name", { count: "exact", head: true }),
    sb.from("backup_files").select("backed_up_at").order("backed_up_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const lastCopy = (lastFile.data?.backed_up_at as string | undefined) ?? null;
  const runs = ((runsRes.data ?? []) as BackupRun[]).map((r) => ({
    ...r,
    failures: Array.isArray(r.failures) ? r.failures : [],
    stopped: r.status === "running" ? runIsStale(r.started_at, [r.progress_at, lastCopy].filter(Boolean).sort().pop() ?? null) : false,
  }));
  const lastGood = runs.find((r) => r.status === "ok" || r.status === "partial") ?? null;
  return {
    flagOn,
    configured: backupConfigured(),
    bucket: process.env.S3_BUCKET ?? null,
    settings,
    schedule: describeSchedule(settings),
    runs,
    running: runs.find((r) => r.status === "running" && !r.stopped) ?? null,
    lastGood: lastGood?.finished_at ?? null,
    missed: backupMissed(settings, lastGood?.finished_at ?? null),
    lastDatabase: runs.find((r) => r.db_key) ?? null,
    filesOnServer: onServer.count ?? 0,
    lastCopy,
    location: BACKUP_LOCATION,
    /** The server's clock, so "updated … ago" doesn't depend on the viewer's computer clock. */
    now: new Date().toISOString(),
  };
}
export type BackupOverview = Awaited<ReturnType<typeof backupOverview>>;
