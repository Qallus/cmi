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

// ── Settings: when backups run and what they include ──

export type BackupSettings = { run_hour: number; days: number[]; include_database: boolean; excluded_buckets: string[] };
export const DEFAULT_SETTINGS: BackupSettings = { run_hour: 2, days: [0, 1, 2, 3, 4, 5, 6], include_database: true, excluded_buckets: [] };
export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Arizona has no daylight saving: always UTC−7. */
const AZ_OFFSET_MS = 7 * 3600 * 1000;
const HOUR_MS = 3600 * 1000;

/** Weekday (0 = Sunday) and hour in Arizona. */
export function arizonaClock(at: Date = new Date()): { day: number; hour: number } {
  const az = new Date(at.getTime() - AZ_OFFSET_MS);
  return { day: az.getUTCDay(), hour: az.getUTCHours() };
}

/** Clean settings from the form or a tool: a valid hour, at least one day, sorted. */
export function normalizeSettings(input: Partial<BackupSettings>, base: BackupSettings = DEFAULT_SETTINGS): BackupSettings {
  const hour = Number(input.run_hour ?? base.run_hour);
  const days = [...new Set((input.days ?? base.days).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new Error("The time must be a whole hour from 0 to 23.");
  if (!days.length) throw new Error("Pick at least one day.");
  const excluded = [...new Set((input.excluded_buckets ?? base.excluded_buckets).map((b) => String(b).trim()).filter(Boolean))].sort();
  return { run_hour: hour, days, include_database: input.include_database ?? base.include_database, excluded_buckets: excluded };
}

/**
 * Whether the hourly Coolify task should start a backup now: it's the chosen
 * hour on a chosen day, and no scheduled run has started in the last 50 minutes.
 */
export function backupDue(s: BackupSettings, lastScheduledStart: string | null, now: Date = new Date()): boolean {
  const { day, hour } = arizonaClock(now);
  if (hour !== s.run_hour || !s.days.includes(day)) return false;
  return !lastScheduledStart || now.getTime() - new Date(lastScheduledStart).getTime() > 50 * 60 * 1000;
}

/** The most recent scheduled start at or before `at`, or null if none in the last 8 days. */
export function lastScheduledSlot(s: BackupSettings, at: Date = new Date()): Date | null {
  for (let i = 0; i <= 8; i++) {
    const azMidnight = Math.floor((at.getTime() - AZ_OFFSET_MS) / (24 * HOUR_MS)) * 24 * HOUR_MS - i * 24 * HOUR_MS;
    const slot = new Date(azMidnight + s.run_hour * HOUR_MS + AZ_OFFSET_MS);
    if (slot.getTime() <= at.getTime() && s.days.includes(arizonaClock(slot).day)) return slot;
  }
  return null;
}

/** Missed: the last scheduled start at least 3 hours ago has no good backup after it. */
export function backupMissed(s: BackupSettings, lastGoodFinished: string | null, now: Date = new Date()): boolean {
  const slot = lastScheduledSlot(s, new Date(now.getTime() - 3 * HOUR_MS));
  if (!slot) return false;
  return !lastGoodFinished || new Date(lastGoodFinished).getTime() < slot.getTime();
}

/** "2 AM every day", "11 PM Mon, Wed, Fri". */
export function describeSchedule(s: BackupSettings): string {
  const h = s.run_hour % 12 === 0 ? 12 : s.run_hour % 12;
  const time = `${h} ${s.run_hour < 12 ? "AM" : "PM"}`;
  const days = s.days.length === 7 ? "every day" : s.days.join() === "1,2,3,4,5" ? "Monday to Friday" : s.days.map((d) => DAY_NAMES[d]).join(", ");
  return `${time} ${days}`;
}
