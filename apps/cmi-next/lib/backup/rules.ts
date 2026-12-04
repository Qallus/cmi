// Nightly backup rules with no I/O. Tested.

export const BACKUP_FLAG = "office_backup";
export const BACKUP_ROOT = "CMI Backups";
/** A run older than this is treated as dead, so a new one can start. */
export const STALE_RUN_MS = 3 * 60 * 60 * 1000;
/** A run that hasn't copied anything for this long was stopped (e.g. by a redeploy). */
export const NO_PROGRESS_MS = 30 * 60 * 1000;

/** Whether a run still marked running has really stopped: no progress for 30 minutes, or 3 hours in all. */
export function runIsStale(startedAt: string, lastProgressAt: string | null, now = Date.now()): boolean {
  const started = new Date(startedAt).getTime();
  const last = Math.max(started, lastProgressAt ? new Date(lastProgressAt).getTime() : 0);
  return now - started >= STALE_RUN_MS || now - last >= NO_PROGRESS_MS;
}

/** No good backup for this long means one was missed. */
export const MISSED_AFTER_MS = 26 * 60 * 60 * 1000;

export type StoredObject = { bucket: string; name: string; updated_at: string | null; size: number | null };
export type BackedUp = { bucket: string; name: string; updated_at: string | null; size: number | null };

/** Where a Supabase file goes on the office server. */
export const fileKey = (bucket: string, name: string) => `${BACKUP_ROOT}/files/${bucket}/${name}`;
/** Where the version a changed file replaced is kept. */
export const replacedKey = (bucket: string, name: string, day: string) => `${BACKUP_ROOT}/replaced/${day}/${bucket}/${name}`;
export const databaseKey = (day: string) => `${BACKUP_ROOT}/database/${day}.jsonl.gz`;

/** Files that are new, or changed since the last copy. Nothing is ever removed because Supabase removed it. */
export function filesToCopy(objects: StoredObject[], done: BackedUp[]): StoredObject[] {
  const have = new Map(done.map((d) => [`${d.bucket}\u0000${d.name}`, d]));
  return objects.filter((o) => {
    const d = have.get(`${o.bucket}\u0000${o.name}`);
    return !d || d.updated_at !== o.updated_at || Number(d.size) !== Number(o.size);
  });
}

/**
 * Database copies to keep: the newest 30 days, plus the first copy of each of
 * the last 12 months. Days are YYYY-MM-DD.
 */
export function databaseCopiesToDelete(days: string[]): string[] {
  const sorted = [...new Set(days)].sort().reverse();
  const keep = new Set(sorted.slice(0, 30));
  const months = new Map<string, string>();
  for (const d of [...sorted].reverse()) if (!months.has(d.slice(0, 7))) months.set(d.slice(0, 7), d);
  for (const d of [...months.values()].sort().reverse().slice(0, 12)) keep.add(d);
  return sorted.filter((d) => !keep.has(d));
}

/** The day in Arizona for a time, YYYY-MM-DD. */
export function arizonaDay(at: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Phoenix", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** Overall result of a run. */
export function runStatus(failures: number, dbOk: boolean): "ok" | "partial" | "failed" {
  if (!dbOk && failures) return "failed";
  return failures || !dbOk ? "partial" : "ok";
}
