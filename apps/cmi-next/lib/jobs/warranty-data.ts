// Warranty records: coverage per job, extensions, the default length and the
// On Hold / Warranty page rows. Server only. Changes are Super Admin only; the
// routes check that, and every change is written to the job's activity log.
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { isFeatureEnabled } from "@/lib/flags";
import { JobError, defaultWarrantyMonths, loadJobList, type JobListRow } from "./data";
import { LIFECYCLE_FLAG } from "./lifecycle";
import { arizonaToday, cleanDate, cleanMonths, coverage, hasWarranty, type Coverage } from "./warranty";

type Actor = { name?: string | null; id?: string | null };
export type WarrantyExtension = { id: string; job_id: string; months: number; purchased_on: string | null; note: string | null; created_by_name: string | null; created_at: string };
export type WarrantyRow = JobListRow & { coverage: Coverage; extension_months: number; open_claims: number };

const DONE_CLAIMS = ["completed", "closed", "resolved", "denied", "declined", "cancelled"];

async function log(jobId: string, detail: string, actor?: Actor) {
  await getSupabaseAdmin().from("job_activity_logs").insert({ job_id: jobId, action: "warranty_changed", detail, actor: actor?.name ?? null, actor_id: actor?.id ?? null });
}

async function extensionMonths(jobIds?: string[]): Promise<Map<string, number>> {
  let q = getSupabaseAdmin().from("job_warranty_extensions").select("job_id, months");
  if (jobIds) q = q.in("job_id", jobIds);
  const { data, error } = await q;
  if (error) throw new JobError(error.message, 500);
  const out = new Map<string, number>();
  for (const e of data ?? []) out.set(e.job_id as string, (out.get(e.job_id as string) ?? 0) + (e.months as number));
  return out;
}

/** Coverage for every closed job. Empty while the flag is off. */
export async function loadCoverage(): Promise<Map<string, Coverage>> {
  const out = new Map<string, Coverage>();
  if (!(await isFeatureEnabled(LIFECYCLE_FLAG))) return out;
  const { data, error } = await getSupabaseAdmin().from("jobs").select("id, warranty_start_date, warranty_months").in("status", ["closed", "warranty"]).eq("is_template", false);
  if (error) throw new JobError(error.message, 500);
  const ext = await extensionMonths();
  const today = arizonaToday();
  for (const j of data ?? []) out.set(j.id as string, coverage(j, ext.get(j.id as string) ?? 0, today));
  return out;
}

/** Is this job under warranty? undefined = the flag is off or its dates aren't in, so the old rule applies. */
export async function jobCovered(jobId: string): Promise<boolean | undefined> {
  if (!(await isFeatureEnabled(LIFECYCLE_FLAG))) return undefined;
  const { data } = await getSupabaseAdmin().from("jobs").select("status, warranty_start_date, warranty_months").eq("id", jobId).maybeSingle();
  if (!data || !hasWarranty(data.status as string)) return false;
  const c = coverage(data, (await extensionMonths([jobId])).get(jobId) ?? 0, arizonaToday());
  return c.state === "needs_dates" ? undefined : c.state === "active";
}

export async function loadWarrantyRows(): Promise<WarrantyRow[]> {
  const rows = (await loadJobList()).filter((j) => hasWarranty(j.status));
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [ext, { data: claims, error }] = await Promise.all([
    extensionMonths(ids),
    getSupabaseAdmin().from("warranty_requests").select("job_id, status").in("job_id", ids),
  ]);
  if (error) throw new JobError(error.message, 500);
  const open = new Map<string, number>();
  for (const c of claims ?? []) if (!DONE_CLAIMS.includes(String(c.status))) open.set(c.job_id as string, (open.get(c.job_id as string) ?? 0) + 1);
  const today = arizonaToday();
  return rows.map((j) => ({ ...j, coverage: coverage(j, ext.get(j.id) ?? 0, today), extension_months: ext.get(j.id) ?? 0, open_claims: open.get(j.id) ?? 0 }));
}

export type JobWarranty = {
  status: string; closed_on: string | null; warranty_start_date: string | null; warranty_months: number | null;
  extensions: WarrantyExtension[]; coverage: Coverage; default_months: number; claims: Record<string, unknown>[];
};

export async function loadJobWarranty(jobId: string): Promise<JobWarranty> {
  const sb = getSupabaseAdmin();
  const [{ data: job }, { data: ext }, { data: claims }, default_months] = await Promise.all([
    sb.from("jobs").select("status, closed_on, warranty_start_date, warranty_months").eq("id", jobId).maybeSingle(),
    sb.from("job_warranty_extensions").select("id, job_id, months, purchased_on, note, created_by_name, created_at").eq("job_id", jobId).order("created_at"),
    sb.from("warranty_requests").select("*").eq("job_id", jobId).order("submitted_at", { ascending: false }),
    defaultWarrantyMonths(),
  ]);
  if (!job) throw new JobError("Job not found.", 404);
  const extensions = (ext ?? []) as WarrantyExtension[];
  return {
    ...(job as { status: string; closed_on: string | null; warranty_start_date: string | null; warranty_months: number | null }),
    extensions, default_months, claims: claims ?? [],
    coverage: coverage(job, extensions.reduce((n, e) => n + e.months, 0), arizonaToday()),
  };
}

/** Set a closed job's warranty dates. Closing date and start date are optional on their own. */
export async function setJobWarranty(jobId: string, input: Record<string, unknown>, actor?: Actor): Promise<void> {
  const sb = getSupabaseAdmin();
  const { data: before } = await sb.from("jobs").select("status, closed_on, warranty_start_date, warranty_months").eq("id", jobId).maybeSingle();
  if (!before) throw new JobError("Job not found.", 404);
  if (!hasWarranty(before.status as string)) throw new JobError("Only a closed job has a warranty.", 409);
  const patch: Record<string, unknown> = {};
  for (const k of ["closed_on", "warranty_start_date"] as const) {
    if (!(k in input)) continue;
    const v = input[k] === null || input[k] === "" ? null : cleanDate(input[k]);
    if (v === null && input[k] !== null && input[k] !== "") throw new JobError("That date isn't valid.");
    patch[k] = v;
  }
  if ("warranty_months" in input) {
    const m = cleanMonths(input.warranty_months, 0);
    if (m === null) throw new JobError("The warranty length is a whole number of months, 0 to 600.");
    patch.warranty_months = m;
  }
  if (!Object.keys(patch).length) throw new JobError("Nothing to change.");
  const { error } = await sb.from("jobs").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", jobId);
  if (error) throw new JobError(error.message);
  const was = before as Record<string, unknown>;
  const changes = Object.keys(patch).filter((k) => was[k] !== patch[k]).map((k) => `${k.replace(/_/g, " ")}: ${was[k] ?? "none"} → ${patch[k] ?? "none"}`);
  if (changes.length) await log(jobId, changes.join("; "), actor);
}

export async function addExtension(jobId: string, input: Record<string, unknown>, actor?: Actor): Promise<void> {
  const months = cleanMonths(input.months);
  if (months === null) throw new JobError("The extension is a whole number of months, 1 to 600.");
  const sb = getSupabaseAdmin();
  const { data: job } = await sb.from("jobs").select("id").eq("id", jobId).maybeSingle();
  if (!job) throw new JobError("Job not found.", 404);
  const { error } = await sb.from("job_warranty_extensions").insert({
    job_id: jobId, months, purchased_on: cleanDate(input.purchased_on), note: typeof input.note === "string" ? input.note.trim().slice(0, 500) || null : null,
    created_by: actor?.id ?? null, created_by_name: actor?.name ?? null,
  });
  if (error) throw new JobError(error.message);
  await log(jobId, `Extended warranty added: ${months} months`, actor);
}

export async function removeExtension(jobId: string, extensionId: string, actor?: Actor): Promise<void> {
  const { data, error } = await getSupabaseAdmin().from("job_warranty_extensions").delete().eq("id", extensionId).eq("job_id", jobId).select("months").maybeSingle();
  if (error) throw new JobError(error.message);
  if (!data) throw new JobError("Extension not found.", 404);
  await log(jobId, `Extended warranty removed: ${data.months} months`, actor);
}

export async function loadWarrantySettings() {
  const { data } = await getSupabaseAdmin().from("warranty_settings").select("default_months, updated_by_name, updated_at").maybeSingle();
  return data as { default_months: number; updated_by_name: string | null; updated_at: string } | null;
}

export async function saveWarrantySettings(defaultMonths: unknown, actor?: Actor) {
  const m = cleanMonths(defaultMonths);
  if (m === null) throw new JobError("The warranty length is a whole number of months, 1 to 600.");
  const { error } = await getSupabaseAdmin().from("warranty_settings").upsert({ id: true, default_months: m, updated_by: actor?.id ?? null, updated_by_name: actor?.name ?? null, updated_at: new Date().toISOString() });
  if (error) throw new JobError(error.message);
  return loadWarrantySettings();
}
