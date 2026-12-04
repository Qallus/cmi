// Office backup, for Claude and Bolt. Admins and Super Admins can see how backups
// are doing; Super Admins can start one and change the schedule and what's
// included. Starting a backup only copies to the office server; nothing in
// Supabase changes, so it runs straight away (no cmi_confirm).
import { isFeatureEnabled } from "@/lib/flags";
import { backupConfigured, runBackup, saveBackupSettings, startRun, storageAreas } from "@/lib/backup/run";
import { backupOverview } from "@/lib/backup/status";
import { BACKUP_FLAG, DAY_NAMES, describeSchedule } from "@/lib/backup/rules";
import type { McpCaller } from "./auth";
import type { McpTool } from "./tools";

const obj = (properties: Record<string, unknown> = {}, required: string[] = []) => ({ type: "object", properties, required });
const isAdmin = (c: McpCaller) => ["super_admin", "admin"].includes(c.ctx.role);
const isSuperAdmin = (c: McpCaller) => c.ctx.role === "super_admin";
const az = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("en-US", { timeZone: "America/Phoenix" }) : null);
const mb = (bytes: number | null | undefined) => (bytes == null ? null : `${(Number(bytes) / 1_048_576).toFixed(1)} MB`);

async function status() {
  const o = await backupOverview();
  const r = o.running;
  return {
    switched_on: o.flagOn,
    office_server_connected: o.configured,
    schedule: `${o.schedule}, Arizona time`,
    includes: { database: o.settings.include_database, storage_areas_left_out: o.settings.excluded_buckets },
    last_good_backup: az(o.lastGood),
    missed_a_scheduled_backup: o.missed,
    files_on_office_server: o.filesOnServer,
    running_now: r
      ? {
          started: az(r.started_at), started_by: r.started_by ?? "schedule", step: r.phase,
          files_copied: r.files_copied, of_files: r.files_total, size_copied: mb(r.bytes_copied), of_size: mb(r.bytes_total),
          last_copied_to: r.current_path, last_update: az(r.progress_at),
        }
      : null,
    a_run_stopped_before_finishing: o.runs.some((x) => x.stopped),
    recent_runs: o.runs.slice(0, 5).map((x) => ({
      kind: x.kind, by: x.started_by ?? (x.kind === "manual" ? null : "schedule"), result: x.stopped ? "stopped" : x.status,
      started: az(x.started_at), finished: az(x.finished_at), files_copied: x.files_copied, of_files: x.files_total ?? x.files_seen,
      size: mb(x.bytes_copied), database_copy: x.db_key ?? null, database_size: mb(x.db_bytes), problems: x.failures.length, error: x.error ?? null,
    })),
    where_backups_are: {
      server: `Garage (S3 storage) on the CMI office server${o.bucket ? `, bucket "${o.bucket}"` : ""}, folder "${o.location.folder}".`,
      files: o.location.files, earlier_versions: o.location.replaced, database: o.location.database,
      how_to_open: "Garage keeps data in its own format, so open backups with an S3 app (Cyberduck or WinSCP) using the S3_* settings, not the server's folders. Steps: docs/features/office-backup/RESTORE.md.",
    },
    dashboard: "Settings → Backups (to the right of Credentials) shows live progress, Back up now, the schedule and what's included.",
  };
}

export function backupTools(): McpTool[] {
  return [
    {
      name: "cmi_backup_status",
      title: "Backup status",
      description: "How backups to the office server are doing: on or off, the schedule and what's included, the last good backup, whether one is running and how far it's got (files and size copied, last file path), recent runs, and where the backups live. Admins and Super Admins.",
      risk: "read",
      inputSchema: () => obj(),
      available: isAdmin,
      run: async () => ({ result: await status() }),
    },
    {
      name: "cmi_backup_run",
      title: "Start a backup now",
      description: "Start a backup to the office server now, the same as the scheduled one: new or changed Supabase files plus a database copy, following the settings. Returns at once; the copy carries on in the background. Follow it with cmi_backup_status. Refused when backups are switched off, the office server isn't connected, or one is already running. Super Admins only.",
      risk: "write",
      inputSchema: () => obj(),
      available: isSuperAdmin,
      run: async (_a, c) => {
        if (!(await isFeatureEnabled(BACKUP_FLAG))) throw new Error("Backups are switched off (Settings → Features → office_backup).");
        if (!backupConfigured()) throw new Error("The office server isn't connected (S3_* settings in Coolify).");
        const startedBy = `${c.ctx.displayName} (via ${c.clientKind === "bolt" ? "Bolt" : "Claude"})`;
        const id = await startRun({ kind: "manual", startedBy });
        if (!id) return { result: { started: false, message: "A backup is already running. Check it with cmi_backup_status." } };
        void runBackup(id, { kind: "manual", startedBy }).catch((e) => console.error("[backup] manual run", e));
        return { result: { started: true, run_id: id, message: "Backup started. It carries on in the background; Settings → Backups shows it live." } };
      },
    },
    {
      name: "cmi_backup_settings",
      title: "Change the backup schedule or what's included",
      description: `Change when backups run (Arizona time) and what they include. Give only what changes. run_hour 0–23; days as numbers 0–6 (${DAY_NAMES.map((d, i) => `${i}=${d}`).join(", ")}); include_database true/false; excluded_buckets = Supabase storage areas to leave out (empty list = back up everything). Call with list_areas true first to see the storage areas and their sizes. Say back the new schedule. Super Admins only.`,
      risk: "write",
      inputSchema: () => obj({
        list_areas: { type: "boolean", description: "Only list the storage areas and the current settings; change nothing." },
        run_hour: { type: "integer", minimum: 0, maximum: 23, description: "Hour to start, Arizona time (2 = 2 AM, 23 = 11 PM)." },
        days: { type: "array", items: { type: "integer", minimum: 0, maximum: 6 }, description: "Days to run, 0 = Sunday … 6 = Saturday." },
        include_database: { type: "boolean", description: "Back up the database too." },
        excluded_buckets: { type: "array", items: { type: "string" }, description: "Storage areas to leave out. [] backs up all of them." },
      }),
      available: isSuperAdmin,
      run: async (a, c) => {
        if (a.list_areas) {
          const o = await backupOverview();
          return { result: { schedule: o.schedule, settings: o.settings, areas: (await storageAreas()).map((x) => ({ ...x, size: mb(x.bytes) })) } };
        }
        const settings = await saveBackupSettings({
          run_hour: a.run_hour as number | undefined, days: a.days as number[] | undefined,
          include_database: a.include_database as boolean | undefined, excluded_buckets: a.excluded_buckets as string[] | undefined,
        }, c.ctx.id);
        return { result: { saved: true, schedule: describeSchedule(settings), settings } };
      },
    },
  ];
}
