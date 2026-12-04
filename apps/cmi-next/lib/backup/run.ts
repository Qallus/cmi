// The nightly backup: copy new or changed Supabase files, and a copy of the
// database, to Garage on the office server. Every copy is read back and checked.
// Server only.
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import {
  CopyObjectCommand, DeleteObjectsCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client,
} from "@aws-sdk/client-s3";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { notifyStaff } from "@/lib/notifications/dispatch";
import {
  arizonaDay, BACKUP_ROOT, backupDue, backupMissed, runIsStale, databaseCopiesToDelete, databaseKey, DEFAULT_SETTINGS, fileKey, filesToCopy,
  normalizeSettings, replacedKey, runStatus,
  type BackedUp, type BackupSettings, type StoredObject,
} from "./rules";

const sb = () => getSupabaseAdmin();
const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");
let _s3: S3Client | null = null;

export function backupConfigured(): boolean {
  return !!(process.env.S3_ENDPOINT && process.env.S3_BUCKET && process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY);
}
function s3(): S3Client {
  if (!backupConfigured()) throw new Error("The office server isn't connected (S3_* settings in Coolify).");
  return (_s3 ??= new S3Client({
    region: process.env.S3_REGION || "garage", endpoint: process.env.S3_ENDPOINT, forcePathStyle: true,
    credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID!, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY! },
  }));
}
const BUCKET = () => process.env.S3_BUCKET!;

async function put(key: string, body: Buffer, type: string): Promise<void> {
  await s3().send(new PutObjectCommand({ Bucket: BUCKET(), Key: key, Body: body, ContentType: type, ContentLength: body.length }));
  // Read it back: a copy only counts once it matches.
  const got = await s3().send(new GetObjectCommand({ Bucket: BUCKET(), Key: key }));
  const back = Buffer.from(await got.Body!.transformToByteArray());
  if (sha256(back) !== sha256(body)) throw new Error("the copy on the office server doesn't match");
}

async function listKeys(prefix: string): Promise<string[]> {
  const keys: string[] = [];
  let token: string | undefined;
  do {
    const r = await s3().send(new ListObjectsV2Command({ Bucket: BUCKET(), Prefix: prefix, ContinuationToken: token }));
    for (const o of r.Contents ?? []) if (o.Key) keys.push(o.Key);
    token = r.IsTruncated ? r.NextContinuationToken : undefined;
  } while (token);
  return keys;
}

async function superAdmins(): Promise<string[]> {
  const { data } = await sb().from("staff_users").select("id").eq("role_slug", "super_admin").eq("status", "active");
  return (data ?? []).map((r) => r.id as string);
}
async function alert(title: string, body: string, dedupeKey: string) {
  await notifyStaff({
    recipientIds: await superAdmins(), kind: "backup_alert", title, body, url: "/dashboard/settings?tab=backups", dedupeKey,
    email: { subject: title, ctaLabel: "Open Backups", content: { eyebrow: "Backups", heading: title, paragraphs: [body, "Settings → Backups shows every run."] } },
  });
}

type Options = { kind?: "nightly" | "manual" | "test"; maxFiles?: number; skipDatabase?: boolean; root?: string; startedBy?: string };

/** When backups run and what they include (Settings → Backups). */
export async function getBackupSettings(): Promise<BackupSettings & { updated_at: string | null }> {
  const { data } = await sb().from("backup_settings").select("run_hour, days, include_database, excluded_buckets, updated_at").eq("id", 1).maybeSingle();
  if (!data) return { ...DEFAULT_SETTINGS, updated_at: null };
  return { ...normalizeSettings(data as Partial<BackupSettings>), updated_at: (data.updated_at as string) ?? null };
}

export async function saveBackupSettings(input: Partial<BackupSettings>, by: string): Promise<BackupSettings> {
  const next = normalizeSettings(input, await getBackupSettings());
  const { error } = await sb().from("backup_settings").upsert({ id: 1, ...next, updated_by: by, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  return next;
}

/** Supabase storage areas with how many files and how much each holds, for the What to back up switches. */
export async function storageAreas(): Promise<{ bucket: string; files: number; bytes: number }[]> {
  const by = new Map<string, { files: number; bytes: number }>();
  for (const o of await listStorageObjects()) {
    const a = by.get(o.bucket) ?? { files: 0, bytes: 0 };
    a.files++; a.bytes += Number(o.size ?? 0); by.set(o.bucket, a);
  }
  return [...by.entries()].map(([bucket, a]) => ({ bucket, ...a })).sort((x, y) => x.bucket.localeCompare(y.bucket));
}

/** For the hourly Coolify task: start a scheduled backup when one is due. */
export async function scheduledBackupDue(): Promise<boolean> {
  const { data } = await sb().from("backup_runs").select("started_at").eq("kind", "nightly").order("started_at", { ascending: false }).limit(1).maybeSingle();
  return backupDue(await getBackupSettings(), (data?.started_at as string | undefined) ?? null);
}
export type RunSummary = { id: string; status: string; files_seen: number; files_copied: number; bytes_copied: number; failures: { what: string; error: string }[]; db_key: string | null };

/** Every Supabase file, in pages: the API returns at most 1,000 rows per request. */
export async function listStorageObjects(): Promise<StoredObject[]> {
  const all: StoredObject[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb().rpc("backup_storage_objects").range(from, from + 999);
    if (error) throw new Error(`Couldn't list Supabase files: ${error.message}`);
    all.push(...((data ?? []) as StoredObject[]));
    if ((data ?? []).length < 1000) return all;
  }
}

/** Start a run, unless one is already going. Returns its id, or null when one is running. */
export async function startRun(opts: Options = {}): Promise<string | null> {
  const { data: running } = await sb().from("backup_runs").select("id, started_at, progress_at").eq("status", "running").order("started_at", { ascending: false }).limit(1).maybeSingle();
  if (running) {
    const { data: lastFile } = await sb().from("backup_files").select("backed_up_at").order("backed_up_at", { ascending: false }).limit(1).maybeSingle();
    const last = [running.progress_at as string | null, lastFile?.backed_up_at as string | undefined].filter(Boolean).sort().pop() ?? null;
    if (!runIsStale(running.started_at as string, last)) return null;
  }
  if (running) await sb().from("backup_runs").update({ status: "failed", finished_at: new Date().toISOString(), error: "Stopped before finishing." }).eq("id", running.id);
  const { data, error } = await sb().from("backup_runs").insert({ kind: opts.kind ?? "nightly", phase: "listing", progress_at: new Date().toISOString(), started_by: opts.startedBy ?? null }).select("id").single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

export async function runBackup(runId: string, opts: Options = {}): Promise<RunSummary> {
  const failures: { what: string; error: string }[] = [];
  const day = arizonaDay();
  const root = opts.root ?? BACKUP_ROOT;
  const k = (key: string) => (root === BACKUP_ROOT ? key : key.replace(BACKUP_ROOT, root));
  let seen = 0, copied = 0, bytes = 0, dbKey: string | null = null, dbBytes: number | null = null, dbTables: number | null = null, fatal: string | null = null;
  const settings = await getBackupSettings();
  const skipDatabase = opts.skipDatabase ?? !settings.include_database;
  const progress = (fields: Record<string, unknown>) =>
    sb().from("backup_runs").update({ ...fields, progress_at: new Date().toISOString() }).eq("id", runId).then(() => undefined, () => undefined);
  try {
    // 1. Files (leaving out any storage areas switched off in Settings → Backups).
    const excluded = new Set(settings.excluded_buckets);
    const objects = (await listStorageObjects()).filter((o) => !excluded.has(o.bucket));
    const done: BackedUp[] = [];
    for (let from = 0; ; from += 1000) {
      const { data: page, error: e } = await sb().from("backup_files").select("bucket, name, updated_at, size, sha256").range(from, from + 999);
      if (e) throw new Error(e.message);
      done.push(...((page ?? []) as BackedUp[]));
      if ((page ?? []).length < 1000) break;
    }
    const all = (objects ?? []) as StoredObject[];
    seen = all.length;
    const shaOf = new Map(done.map((d) => [`${d.bucket}\u0000${d.name}`, (d as BackedUp & { sha256: string }).sha256]));
    const todo = filesToCopy(all, root === BACKUP_ROOT ? done : []).slice(0, opts.maxFiles ?? Infinity);
    await progress({ phase: "files", files_seen: seen, files_total: todo.length, bytes_total: todo.reduce((n, o) => n + Number(o.size ?? 0), 0) });
    let next = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (next < todo.length) {
        const o = todo[next++];
        try {
          const { data: blob, error: de } = await sb().storage.from(o.bucket).download(o.name);
          if (de || !blob) throw new Error(de?.message ?? "couldn't download");
          const buf = Buffer.from(await blob.arrayBuffer());
          const hash = sha256(buf), key = k(fileKey(o.bucket, o.name));
          const before = shaOf.get(`${o.bucket}\u0000${o.name}`);
          if (before && before !== hash) {
            // A file was replaced in Supabase: keep the old one too.
            await s3().send(new CopyObjectCommand({ Bucket: BUCKET(), Key: k(replacedKey(o.bucket, o.name, day)), CopySource: encodeURI(`${BUCKET()}/${key}`) }));
          }
          await put(key, buf, blob.type || "application/octet-stream");
          if (root === BACKUP_ROOT) {
            const { error: ue } = await sb().from("backup_files").upsert({ bucket: o.bucket, name: o.name, backup_key: key, updated_at: o.updated_at, size: buf.length, sha256: hash, backed_up_at: new Date().toISOString() });
            if (ue) throw new Error(ue.message);
          }
          copied++; bytes += buf.length;
          // Show progress on Settings → Backups while the run goes.
          if (copied % 5 === 0 || copied === todo.length) await progress({ files_copied: copied, bytes_copied: bytes, current_path: key });
        } catch (e) {
          failures.push({ what: `${o.bucket}/${o.name}`, error: (e as Error).message.slice(0, 200) });
        }
      }
    }));

    // 2. Database: every public table, plus the sign-in list, one JSON row per line.
    if (!skipDatabase) {
      await progress({ phase: "database", files_copied: copied, bytes_copied: bytes });
      try {
        const { data: tables, error: te } = await sb().rpc("backup_table_names");
        if (te) throw new Error(te.message);
        const lines: string[] = [JSON.stringify({ backup: "CMI database", day, at: new Date().toISOString(), restore: "docs/features/office-backup/RESTORE.md" })];
        for (const { name } of (tables ?? []) as { name: string }[]) {
          for (let off = 0; ; off += 2000) {
            const { data: rows, error: re } = await sb().rpc("backup_table_page", { t: name, off, lim: 2000 });
            if (re) throw new Error(`${name}: ${re.message}`);
            for (const row of (rows ?? []) as unknown[]) lines.push(JSON.stringify({ table: name, row }));
            if ((rows as unknown[] ?? []).length < 2000) break;
          }
        }
        for (let page = 1; ; page++) {
          const { data, error: ae } = await sb().auth.admin.listUsers({ page, perPage: 1000 });
          if (ae) throw new Error(`sign-ins: ${ae.message}`);
          for (const u of data.users) lines.push(JSON.stringify({ table: "auth.users", row: { id: u.id, email: u.email, phone: u.phone, created_at: u.created_at, last_sign_in_at: u.last_sign_in_at, app_metadata: u.app_metadata, user_metadata: u.user_metadata } }));
          if (data.users.length < 1000) break;
        }
        const gz = gzipSync(Buffer.from(lines.join("\n")));
        dbKey = k(databaseKey(day));
        await put(dbKey, gz, "application/gzip");
        dbBytes = gz.length; dbTables = (tables ?? []).length;
        // Keep 30 days and one a month for a year.
        const prefix = k(`${BACKUP_ROOT}/database/`);
        const keys = await listKeys(prefix);
        const days = keys.map((x) => x.slice(prefix.length, prefix.length + 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
        const drop = databaseCopiesToDelete(days).map((d) => k(databaseKey(d)));
        if (drop.length) await s3().send(new DeleteObjectsCommand({ Bucket: BUCKET(), Delete: { Objects: drop.map((Key) => ({ Key })) } }));
      } catch (e) {
        dbKey = null;
        failures.push({ what: "database", error: (e as Error).message.slice(0, 300) });
      }
    }
  } catch (e) {
    fatal = (e as Error).message;
  }

  const dbOk = skipDatabase ? true : !!dbKey;
  const status = fatal ? "failed" : runStatus(failures.length, dbOk);
  await sb().from("backup_runs").update({
    status, phase: "done", progress_at: new Date().toISOString(), finished_at: new Date().toISOString(), files_seen: seen, files_copied: copied, bytes_copied: bytes,
    db_key: dbKey, db_bytes: dbBytes, db_tables: dbTables, failures: failures.slice(0, 100), error: fatal,
  }).eq("id", runId);
  if (status !== "ok" && opts.kind !== "test") {
    await alert(
      status === "failed" ? "The nightly backup failed" : "The nightly backup missed some files",
      fatal ?? `${failures.length} problem${failures.length === 1 ? "" : "s"}: ${failures.slice(0, 3).map((f) => `${f.what} (${f.error})`).join("; ")}`,
      `backup:${runId}`,
    ).catch(() => undefined);
  }
  return { id: runId, status, files_seen: seen, files_copied: copied, bytes_copied: bytes, failures, db_key: dbKey };
}

/** Morning check: alert Super Admins when there's been no good backup in over a day. */
export async function checkRecentBackup(): Promise<{ ok: boolean; last: string | null }> {
  const { data } = await sb().from("backup_runs").select("finished_at").in("status", ["ok", "partial"]).neq("kind", "test").order("finished_at", { ascending: false }).limit(1).maybeSingle();
  const last = (data?.finished_at as string | undefined) ?? null;
  const ok = !backupMissed(await getBackupSettings(), last);
  if (!ok) await alert("A scheduled backup didn't happen", last ? `The last good backup finished ${new Date(last).toLocaleString("en-US", { timeZone: "America/Phoenix" })}.` : "No backup has finished yet.", `backup-missed:${arizonaDay()}`);
  return { ok, last };
}
