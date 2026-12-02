// Data-access layer for the Jobs feature. All access uses the service-role
// client (RLS bypassed server-side); role gating lives in the API routes.
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { geocodeAddress } from "./geocode";
import { ALL_JOB_STATUSES, opportunityStageToJobStatus } from "./status";
import { jobTeamRole } from "./team-roles";
import { linkOpportunityToJob } from "@/lib/projections/links";
import { notifyJobTeamAdded } from "@/lib/notifications/assignments";
import { cleanConditions } from "@/lib/inspections/conditions";
import { isFeatureEnabled } from "@/lib/flags";
import { bringBackTo, LIFECYCLE_FLAG, moveFields, pickableStatuses, moveProblem, type MoveProblem } from "./lifecycle";
import { arizonaToday, DEFAULT_WARRANTY_MONTHS } from "./warranty";
import type {
  Job, JobDraft, JobType, JobGroup, JobContact, JobInternalUser, JobVendor,
  JobSettings, JobInsurance, JobWithRelations, JobStats, PriceSummary, JobStatus,
} from "./types";

type Actor = { name?: string | null; id?: string | null };

// A denormalized row for the Jobs List / Map (derived client/PM/type fields).
export type JobListRow = Job & {
  type_name: string | null;
  type_color: string | null;
  group_name: string | null;
  clients: { name: string; phone: string | null }[];
  project_managers: string[];
  /** Punch items across the job's lists that aren't archived. */
  punch: { total: number; open: number; lists: number };
};

export class JobError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

/** A status change the lifecycle rules refuse (lifecycle.ts). */
export class JobMoveError extends JobError {
  problem: MoveProblem;
  constructor(problem: MoveProblem) {
    super(problem.message, 422);
    this.name = "JobMoveError";
    this.problem = problem;
  }
}

// Raised when an optimistic-concurrency save loses (the job changed on another
// device/tab since it was loaded). Carries the current server row so the client
// can show it and let the user reload or overwrite.
export class JobConflictError extends JobError {
  current: Job;
  constructor(current: Job) {
    super("This job was changed on another device.", 409);
    this.name = "JobConflictError";
    this.current = current;
  }
}

function fullAddress(d: Partial<Job>): string | null {
  const s = [d.street_address, d.city, d.state, d.zip_code].map((x) => (x ?? "").trim()).filter(Boolean);
  return s.length ? s.join(", ") : null;
}

function sanitize(draft: Partial<Job>): Partial<Job> {
  const clone = { ...draft } as Record<string, unknown>;
  delete clone.id; delete clone.job_number; delete clone.created_at; delete clone.updated_at; delete clone.archived_at;
  // Set by status moves and the Super Admin warranty routes only.
  for (const k of ["on_hold_at", "on_hold_reason", "on_hold_until", "on_hold_from", "closed_on", "warranty_start_date", "warranty_months"]) delete clone[k];
  // Inspection profile: blanks become null, unknown conditions are dropped.
  if ("jurisdiction_code" in clone) clone.jurisdiction_code = String(clone.jurisdiction_code ?? "").trim().toUpperCase() || null;
  if ("inspection_scope" in clone) {
    const s = String(clone.inspection_scope ?? "").trim().toUpperCase();
    clone.inspection_scope = s === "NEW" || s === "ADD" || s === "REN" ? s : null;
  }
  if ("inspection_conditions" in clone) clone.inspection_conditions = cleanConditions(clone.inspection_conditions);
  return clone as Partial<Job>;
}

// job_name must be globally unique (doc requirement). Append " (n)" on collision
// so conversions/templates don't fail hard on a duplicate name.
async function ensureUniqueJobName(base: string): Promise<string> {
  const sb = getSupabaseAdmin();
  const root = base.trim() || "New Job";
  let candidate = root;
  for (let i = 0; i < 50; i++) {
    const { data } = await sb.from("jobs").select("id").eq("job_name", candidate).maybeSingle();
    if (!data) return candidate;
    candidate = `${root} (${i + 2})`;
  }
  return `${root} ${Date.now().toString(36)}`;
}

async function logJobActivity(jobId: string, action: string, detail: string | null, actor?: Actor) {
  await getSupabaseAdmin().from("job_activity_logs").insert({
    job_id: jobId, action, detail: detail ?? null,
    actor: actor?.name ?? null, actor_id: actor?.id ?? null,
  });
}

// ─── Reference data ────────────────────────────────────────────
export async function loadJobTypes(): Promise<JobType[]> {
  const { data, error } = await getSupabaseAdmin().from("job_types").select("*").order("sort_order");
  if (error) throw new Error(error.message);
  return (data ?? []) as JobType[];
}
export async function loadJobGroups(): Promise<JobGroup[]> {
  const { data, error } = await getSupabaseAdmin().from("job_groups").select("*").order("sort_order");
  if (error) throw new Error(error.message);
  return (data ?? []) as JobGroup[];
}
export async function createJobType(input: Partial<JobType>): Promise<JobType> {
  const { data, error } = await getSupabaseAdmin().from("job_types").insert(input).select().single();
  if (error) throw new JobError(error.message);
  return data as JobType;
}
export async function createJobGroup(input: Partial<JobGroup>): Promise<JobGroup> {
  const { data, error } = await getSupabaseAdmin().from("job_groups").insert(input).select().single();
  if (error) throw new JobError(error.message);
  return data as JobGroup;
}

// ─── List (denormalized rows for table + map) ──────────────────
export async function loadJobList(opts?: { includeTemplates?: boolean; includeArchived?: boolean }): Promise<JobListRow[]> {
  const sb = getSupabaseAdmin();
  let q = sb.from("jobs").select("*").order("created_at", { ascending: false });
  if (!opts?.includeArchived) q = q.is("archived_at", null);
  if (!opts?.includeTemplates) q = q.eq("is_template", false);
  const { data: jobs, error } = await q;
  if (error) throw new Error(error.message);
  const rows = (jobs ?? []) as Job[];
  if (rows.length === 0) return [];

  const jobIds = rows.map((j) => j.id);
  const [{ data: types }, { data: groups }, { data: jcs }, { data: jus }] = await Promise.all([
    sb.from("job_types").select("id,name,color"),
    sb.from("job_groups").select("id,name"),
    sb.from("job_contacts").select("job_id,is_primary,contact:contacts(first_name,last_name,phone)").in("job_id", jobIds),
    sb.from("job_internal_users").select("job_id,role,user:staff_users(display_name)").in("job_id", jobIds),
  ]);

  const punch = await punchCounts(jobIds);
  const typeMap = new Map((types ?? []).map((t) => [t.id, t]));
  const groupMap = new Map((groups ?? []).map((g) => [g.id, g]));
  const clientsByJob = new Map<string, { name: string; phone: string | null }[]>();
  for (const row of (jcs ?? []) as { job_id: string; is_primary: boolean; contact: { first_name?: string; last_name?: string; phone?: string | null } | null }[]) {
    const c = row.contact;
    if (!c) continue;
    const name = `${c.first_name ?? ""} ${c.last_name ?? ""}`.trim();
    const list = clientsByJob.get(row.job_id) ?? [];
    if (row.is_primary) list.unshift({ name, phone: c.phone ?? null });
    else list.push({ name, phone: c.phone ?? null });
    clientsByJob.set(row.job_id, list);
  }
  // PM column/filter: only team members with the Project Manager role.
  const pmByJob = new Map<string, string[]>();
  for (const row of (jus ?? []) as { job_id: string; role: string | null; user: { display_name?: string | null } | null }[]) {
    if (!row.user?.display_name || jobTeamRole(row.role) !== "Project Manager") continue;
    const list = pmByJob.get(row.job_id) ?? [];
    list.push(row.user.display_name);
    pmByJob.set(row.job_id, list);
  }

  return rows.map((j) => ({
    ...j,
    type_name: j.job_type_id ? typeMap.get(j.job_type_id)?.name ?? null : null,
    type_color: j.job_type_id ? typeMap.get(j.job_type_id)?.color ?? null : null,
    group_name: j.job_group_id ? groupMap.get(j.job_group_id)?.name ?? null : null,
    clients: clientsByJob.get(j.id) ?? [],
    // Manual PM text is "Name — email · phone"; the list shows just the name.
    project_managers: [...(pmByJob.get(j.id) ?? []), ...(j.project_manager ? [j.project_manager.split(" — ")[0]] : [])],
    punch: punch.get(j.id) ?? { total: 0, open: 0, lists: 0 },
  }));
}

/** Punch items per job, from lists that aren't archived. */
export async function punchCounts(jobIds: string[]): Promise<Map<string, { total: number; open: number; lists: number }>> {
  const sb = getSupabaseAdmin();
  const out = new Map<string, { total: number; open: number; lists: number }>();
  if (!jobIds.length) return out;
  const { data: lists, error } = await sb.from("punch_lists").select("id, job_id").in("job_id", jobIds).is("archived_at", null);
  if (error) throw new JobError(error.message, 500);
  const jobOf = new Map((lists ?? []).map((l) => [l.id as string, l.job_id as string]));
  for (const jobId of jobOf.values()) {
    const c = out.get(jobId) ?? { total: 0, open: 0, lists: 0 };
    c.lists += 1;
    out.set(jobId, c);
  }
  // Supabase returns at most 1,000 rows a call.
  const listIds = [...jobOf.keys()];
  for (let from = 0; listIds.length; from += 1000) {
    const { data: items, error: e } = await sb.from("punch_items").select("list_id, completed_at").in("list_id", listIds).order("id").range(from, from + 999);
    if (e) throw new JobError(e.message, 500);
    for (const i of items ?? []) {
      const c = out.get(jobOf.get(i.list_id as string)!)!;
      c.total += 1;
      if (!i.completed_at) c.open += 1;
    }
    if ((items ?? []).length < 1000) break;
  }
  return out;
}

/** The length new warranties get (Settings → Warranty). */
export async function defaultWarrantyMonths(): Promise<number> {
  const { data } = await getSupabaseAdmin().from("warranty_settings").select("default_months").maybeSingle();
  return (data?.default_months as number | undefined) ?? DEFAULT_WARRANTY_MONTHS;
}

export async function loadTemplates(): Promise<Job[]> {
  const { data, error } = await getSupabaseAdmin()
    .from("jobs").select("*").eq("is_template", true).is("archived_at", null).order("job_name");
  if (error) throw new Error(error.message);
  return (data ?? []) as Job[];
}

// ─── Single job with relations ─────────────────────────────────
export async function getJob(id: string): Promise<JobWithRelations | null> {
  const sb = getSupabaseAdmin();
  const { data: job, error } = await sb.from("jobs").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!job) return null;

  const [jt, jg, contacts, users, vendors, settings, insurance] = await Promise.all([
    job.job_type_id ? sb.from("job_types").select("*").eq("id", job.job_type_id).maybeSingle() : Promise.resolve({ data: null }),
    job.job_group_id ? sb.from("job_groups").select("*").eq("id", job.job_group_id).maybeSingle() : Promise.resolve({ data: null }),
    sb.from("job_contacts").select("*, contact:contacts(id,first_name,last_name,email,phone,company)").eq("job_id", id),
    sb.from("job_internal_users").select("*, user:staff_users(id,display_name,email,role_slug)").eq("job_id", id),
    sb.from("job_vendors").select("*, vendor:contacts(id,first_name,last_name,company,email,phone)").eq("job_id", id),
    sb.from("job_settings").select("*").eq("job_id", id).maybeSingle(),
    sb.from("job_insurance").select("*").eq("job_id", id).maybeSingle(),
  ]);

  return {
    ...(job as Job),
    job_type: (jt.data as JobType) ?? null,
    job_group: (jg.data as JobGroup) ?? null,
    contacts: (contacts.data ?? []) as JobContact[],
    internal_users: (users.data ?? []) as JobInternalUser[],
    vendors: (vendors.data ?? []) as JobVendor[],
    settings: (settings.data as JobSettings) ?? null,
    insurance: (insurance.data as JobInsurance) ?? null,
  };
}

// Per-job stat-tile counts for the summary. invoices/staff/contacts are true
// job FKs; documents/contracts match by project name (that table links by
// text, not job_id); quotes/bookings match by the job's client contacts.
export async function getJobStats(job: JobWithRelations): Promise<JobStats> {
  const sb = getSupabaseAdmin();
  const name = (job.job_name ?? "").trim();
  const clientIds = job.contacts.map((c) => c.contact_id).filter(Boolean) as string[];
  const num = (res: { count: number | null }) => res.count ?? 0;
  const head = (table: string) => sb.from(table).select("id", { count: "exact", head: true });

  const docsQ = name ? head("documents").ilike("project", name) : null;
  const contractsQ = name ? head("documents").ilike("project", name).ilike("type", "%contract%") : null;
  const dailyLogsQ = head("daily_logs").eq("job_id", job.id);
  const invoicesQ = head("invoices").eq("job_id", job.id);
  // Selections attached directly (job_id) OR via a reusable association row —
  // mirror loadJobSelections so the stat matches the Selections tab list.
  const selectionsCountP = (async () => {
    const [dir, assoc] = await Promise.all([
      sb.from("project_selections").select("id").eq("job_id", job.id),
      sb.from("selection_associations").select("selection_id").eq("job_id", job.id),
    ]);
    const ids = new Set<string>();
    for (const r of dir.data ?? []) ids.add(r.id as string);
    for (const a of assoc.data ?? []) ids.add(a.selection_id as string);
    return ids.size;
  })();
  const changeOrdersQ = head("change_orders").eq("job_id", job.id);
  const updatesQ = head("job_updates").eq("job_id", job.id);
  const quotesQ = clientIds.length ? head("quotes").in("contact_id", clientIds) : null;
  const bookingsQ = clientIds.length ? head("booking_appointments").in("contact_id", clientIds) : null;

  const [documents, contracts, dailyLogs, invoices, selections, changeOrders, updates, quotes, bookings] = await Promise.all([
    docsQ ? docsQ.then(num) : Promise.resolve(0),
    contractsQ ? contractsQ.then(num) : Promise.resolve(0),
    dailyLogsQ.then(num),
    invoicesQ.then(num),
    selectionsCountP,
    changeOrdersQ.then(num),
    updatesQ.then(num),
    quotesQ ? quotesQ.then(num) : Promise.resolve(0),
    bookingsQ ? bookingsQ.then(num) : Promise.resolve(0),
  ]);

  return {
    documents, contracts, dailyLogs, selections, changeOrders,
    staff: job.internal_users.length,
    vendors: job.vendors.length,
    quotes, invoices,
    contacts: job.contacts.length,
    bookings, updates,
  };
}

// ─── Create / update / archive ─────────────────────────────────
// Creating a job mints its YY_###_Name job number (via the DB trigger), unless
// `numberPrefix` supplies the YY_### (imports that already have one).
// Default job_settings and job_insurance rows are created so the Info tabs
// always have a record to edit.
export async function createJob(draft: JobDraft, actor?: Actor, opts?: { numberPrefix?: string | null }): Promise<Job> {
  const sb = getSupabaseAdmin();
  const clean = sanitize(draft);
  clean.job_name = await ensureUniqueJobName(draft.job_name);
  if (opts?.numberPrefix) clean.job_number = `${opts.numberPrefix}_${clean.job_name}`;
  clean.full_address = fullAddress(clean);

  // Best-effort geocode when we have an address but no coordinates.
  if (clean.full_address && (clean.latitude == null || clean.longitude == null)) {
    const geo = await geocodeAddress(clean);
    if (geo) { clean.latitude = geo.latitude; clean.longitude = geo.longitude; }
  }
  if (actor?.name && !clean.created_by) clean.created_by = actor.name;

  const { data, error } = await sb.from("jobs").insert(clean).select().single();
  if (error) throw new JobError(error.message);
  const job = data as Job;

  await Promise.all([
    sb.from("job_settings").upsert({ job_id: job.id }, { onConflict: "job_id" }),
    sb.from("job_insurance").upsert({ job_id: job.id }, { onConflict: "job_id" }),
  ]);
  await logJobActivity(job.id, "created", `Job created (${job.job_number ?? "template"})`, actor);
  return job;
}

export async function updateJob(
  id: string,
  patch: Partial<JobDraft>,
  actor?: Actor,
  opts?: { expectedUpdatedAt?: string | null; role?: string | null; overridePunch?: boolean; hold?: { reason?: string | null; until?: string | null } },
): Promise<Job> {
  const sb = getSupabaseAdmin();
  const lifecycle = await isFeatureEnabled(LIFECYCLE_FLAG);
  const before = await sb.from("jobs").select("status,job_number,street_address,city,state,zip_code,latitude,longitude").eq("id", id).maybeSingle();
  const clean = sanitize(patch);

  // Status moves follow the lifecycle rules (Punchlist, On Hold, Warranty).
  const moves = !!clean.status && !!before.data && before.data.status !== clean.status;
  let moveNote: string | null = null;
  if (lifecycle && moves) {
    const { data: was } = await sb.from("jobs").select("on_hold_from, closed_on, warranty_start_date, warranty_months").eq("id", id).maybeSingle();
    const from = before.data!.status as string, to = clean.status as string;
    const openPunchItems = to === "closed" ? (await punchCounts([id])).get(id)?.open ?? 0 : 0;
    const problem = moveProblem({ from, to, openPunchItems, role: opts?.role, overridePunch: opts?.overridePunch, holdReason: opts?.hold?.reason });
    if (problem) throw new JobMoveError(problem);
    const fields = moveFields({
      from, to, today: arizonaToday(), now: new Date().toISOString(),
      defaultMonths: to === "closed" ? await defaultWarrantyMonths() : DEFAULT_WARRANTY_MONTHS,
      heldFrom: was?.on_hold_from as string | null, holdReason: opts?.hold?.reason, holdUntil: opts?.hold?.until,
    });
    Object.assign(clean, fields);
    if (openPunchItems > 0) moveNote = `closed with ${openPunchItems} punch items still open (override)`;
    else if (to === "on_hold") moveNote = opts?.hold?.reason?.trim() ?? null;
    else if (fields.warranty_start_date === null && was?.warranty_start_date) moveNote = `warranty cleared (was ${was.warranty_start_date}, ${was.warranty_months} months)`;
  }

  const addressTouched = ["street_address", "city", "state", "zip_code"].some((k) => k in clean);
  if (addressTouched) {
    clean.full_address = fullAddress({ ...(before.data ?? {}), ...clean });
    // Re-geocode when the address changed and no explicit coordinates were sent.
    if (!("latitude" in clean) && !("longitude" in clean)) {
      const geo = await geocodeAddress({ ...(before.data ?? {}), ...clean });
      clean.latitude = geo?.latitude ?? null;
      clean.longitude = geo?.longitude ?? null;
    }
  }

  // Optimistic concurrency: when the caller passes the version it loaded, only
  // write if the row hasn't changed since. A mismatch → conflict (another device).
  let q = sb.from("jobs").update({ ...clean, updated_at: new Date().toISOString() }).eq("id", id);
  if (opts?.expectedUpdatedAt) q = q.eq("updated_at", opts.expectedUpdatedAt);
  const { data, error } = await q.select().maybeSingle();
  if (error) throw new JobError(error.message);
  if (!data) {
    // No row updated: either it's gone, or the version moved (conflict).
    const cur = await sb.from("jobs").select("*").eq("id", id).maybeSingle();
    if (!cur.data) throw new JobError("Job not found.", 404);
    throw new JobConflictError(cur.data as Job);
  }
  const job = data as Job;

  if (before.data && clean.status && before.data.status !== clean.status) {
    await logJobActivity(id, "status_changed", `${before.data.status} → ${clean.status}${moveNote ? `: ${moveNote}` : ""}`, actor);
  }
  return job;
}

/** On Hold → where the job was, or `status`. */
export async function bringBackJob(id: string, status: string | null, actor?: Actor, role?: string | null): Promise<Job> {
  const { data: job } = await getSupabaseAdmin().from("jobs").select("status, on_hold_from").eq("id", id).maybeSingle();
  if (!job) throw new JobError("Job not found.", 404);
  if (job.status !== "on_hold") throw new JobError("This job isn't on hold.", 409);
  const allowed: string[] = pickableStatuses(ALL_JOB_STATUSES);
  if (status && !allowed.includes(status)) throw new JobError("A job can't be brought back to that status.");
  const to = status ?? bringBackTo(job.on_hold_from as string | null, allowed, "active_project");
  return updateJob(id, { status: to as JobStatus }, actor, { role });
}

export async function archiveJob(id: string, actor?: Actor): Promise<void> {
  const sb = getSupabaseAdmin();
  const { error } = await sb.from("jobs").update({ archived_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new JobError(error.message);
  await logJobActivity(id, "archived", "Job archived", actor);
}

export async function restoreJob(id: string, actor?: Actor): Promise<void> {
  const { error } = await getSupabaseAdmin().from("jobs").update({ archived_at: null }).eq("id", id);
  if (error) throw new JobError(error.message);
  await logJobActivity(id, "restored", "Job restored from archive", actor);
}

// Permanent. Child records (contacts, logs, files, invoices…) cascade;
// projections, projects and warranty requests keep their rows with job_id cleared.
export async function deleteJob(id: string): Promise<void> {
  const { error } = await getSupabaseAdmin().from("jobs").delete().eq("id", id);
  if (error) throw new JobError(error.message);
}

// ─── Sub-entities: clients / internal users / vendors ──────────
export async function addJobContact(jobId: string, input: Partial<JobContact>): Promise<JobContact> {
  const { data, error } = await getSupabaseAdmin().from("job_contacts")
    .insert({ job_id: jobId, contact_id: input.contact_id, role: input.role ?? "client", is_primary: input.is_primary ?? false, portal_access_enabled: input.portal_access_enabled ?? false, permissions: input.permissions ?? {} })
    .select("*, contact:contacts(id,first_name,last_name,email,phone,company)").single();
  if (error) throw new JobError(error.message);
  return data as JobContact;
}
export async function updateJobContact(id: string, patch: Partial<JobContact>): Promise<JobContact> {
  const { data, error } = await getSupabaseAdmin().from("job_contacts").update(patch).eq("id", id)
    .select("*, contact:contacts(id,first_name,last_name,email,phone,company)").single();
  if (error) throw new JobError(error.message);
  return data as JobContact;
}
export async function removeJobContact(id: string): Promise<void> {
  const { error } = await getSupabaseAdmin().from("job_contacts").delete().eq("id", id);
  if (error) throw new JobError(error.message);
}

export async function addJobInternalUser(jobId: string, input: Partial<JobInternalUser>, actorId?: string | null): Promise<JobInternalUser> {
  const notify = input.notifications_enabled ?? true;
  const { data, error } = await getSupabaseAdmin().from("job_internal_users")
    .insert({ job_id: jobId, staff_user_id: input.staff_user_id, role: input.role ?? null, access_statuses: input.access_statuses ?? ["open"], notifications_enabled: notify })
    .select("*, user:staff_users(id,display_name,email,role_slug)").single();
  if (error) throw new JobError(error.message);
  const added = data as JobInternalUser;

  // The per-member Notifications checkbox now means something: unticking it
  // while adding someone puts them on the job without telling them.
  if (notify && added.staff_user_id) {
    const { data: job } = await getSupabaseAdmin()
      .from("jobs").select("id, job_name, job_number").eq("id", jobId).maybeSingle();
    if (job) {
      const j = job as { id: string; job_name: string | null; job_number: string | null };
      await notifyJobTeamAdded(
        { id: j.id, name: j.job_name, job_number: j.job_number },
        [added.staff_user_id],
        actorId,
        added.role,
      );
    }
  }
  return added;
}

/**
 * Who on a job's team wants to hear about it.
 *
 * The Notifications checkbox on each team member is stored per job, so a
 * superintendent on eight jobs can stay loud on the two they are actively
 * running. Anything job-scoped should route its recipients through here
 * rather than notifying the whole team.
 */
export async function jobTeamRecipients(jobId: string): Promise<string[]> {
  const { data } = await getSupabaseAdmin()
    .from("job_internal_users")
    .select("staff_user_id")
    .eq("job_id", jobId)
    .eq("notifications_enabled", true);
  return ((data ?? []) as { staff_user_id: string | null }[])
    .map((r) => r.staff_user_id)
    .filter((id): id is string => !!id);
}
/**
 * Who hears about something a CLIENT did on this job: the team with
 * Notifications on, plus the PM (roster role or the job's PM field) even if
 * their box is off, else Admins and Super Admins. See lib/jobs/client-alert.ts.
 */
export async function clientAlertRecipients(jobId: string): Promise<import("./client-alert").AlertPlan> {
  const { clientAlertPlan } = await import("./client-alert");
  const sb = getSupabaseAdmin();
  const [roster, job, staff] = await Promise.all([
    sb.from("job_internal_users").select("staff_user_id, role, notifications_enabled").eq("job_id", jobId),
    sb.from("jobs").select("project_manager").eq("id", jobId).maybeSingle(),
    sb.from("staff_users").select("id, display_name, email, role_slug, status").limit(500),
  ]);
  return clientAlertPlan(
    (roster.data ?? []) as import("./client-alert").AlertRosterRow[],
    (job.data as { project_manager?: string | null } | null)?.project_manager ?? null,
    (staff.data ?? []) as import("./client-alert").AlertStaff[],
  );
}
export async function updateJobInternalUser(id: string, patch: Partial<JobInternalUser>): Promise<JobInternalUser> {
  const { data, error } = await getSupabaseAdmin().from("job_internal_users").update(patch).eq("id", id)
    .select("*, user:staff_users(id,display_name,email,role_slug)").single();
  if (error) throw new JobError(error.message);
  return data as JobInternalUser;
}
export async function removeJobInternalUser(id: string): Promise<void> {
  const { error } = await getSupabaseAdmin().from("job_internal_users").delete().eq("id", id);
  if (error) throw new JobError(error.message);
}

export async function addJobVendor(jobId: string, input: Partial<JobVendor>): Promise<JobVendor> {
  const { data, error } = await getSupabaseAdmin().from("job_vendors")
    .insert({ job_id: jobId, vendor_contact_id: input.vendor_contact_id, role: input.role ?? null, access_permissions: input.access_permissions ?? {}, notifications_enabled: input.notifications_enabled ?? true })
    .select("*, vendor:contacts(id,first_name,last_name,company,email,phone)").single();
  if (error) throw new JobError(error.message);
  return data as JobVendor;
}
export async function updateJobVendor(id: string, patch: Partial<JobVendor>): Promise<JobVendor> {
  const { data, error } = await getSupabaseAdmin().from("job_vendors").update(patch).eq("id", id)
    .select("*, vendor:contacts(id,first_name,last_name,company,email,phone)").single();
  if (error) throw new JobError(error.message);
  return data as JobVendor;
}
export async function removeJobVendor(id: string): Promise<void> {
  const { error } = await getSupabaseAdmin().from("job_vendors").delete().eq("id", id);
  if (error) throw new JobError(error.message);
}

export async function upsertJobSettings(jobId: string, patch: Partial<JobSettings>): Promise<JobSettings> {
  const { data, error } = await getSupabaseAdmin().from("job_settings")
    .upsert({ ...patch, job_id: jobId, updated_at: new Date().toISOString() }, { onConflict: "job_id" })
    .select().single();
  if (error) throw new JobError(error.message);
  return data as JobSettings;
}
export async function upsertJobInsurance(jobId: string, patch: Partial<JobInsurance>): Promise<JobInsurance> {
  const { data, error } = await getSupabaseAdmin().from("job_insurance")
    .upsert({ ...patch, job_id: jobId, updated_at: new Date().toISOString() }, { onConflict: "job_id" })
    .select().single();
  if (error) throw new JobError(error.message);
  return data as JobInsurance;
}

// ─── Lead/Opportunity → Job conversion ─────────────────────────
// Promote a pipeline Opportunity into a real Job. Copies name/address/PM/
// contract from the opportunity, links related_opportunity_id + related_lead_id,
// derives the initial job status from the opportunity's stage, and (if the
// opportunity has a contact) seeds the job's client list.
export async function convertOpportunityToJob(
  opportunityId: string,
  overrides: Partial<JobDraft>,
  actor?: Actor,
): Promise<Job> {
  const sb = getSupabaseAdmin();
  const { data: opp } = await sb.from("pipeline_opportunities").select("*").eq("id", opportunityId).maybeSingle();
  if (!opp) throw new JobError("Opportunity not found.", 404);

  // Reuse an already-linked job if one exists (idempotent promotion).
  const { data: existing } = await sb.from("jobs").select("*").eq("related_opportunity_id", opportunityId).is("archived_at", null).maybeSingle();
  if (existing) return existing as Job;
  // Moved back to Pre-Con earlier: its Job was archived, so bring the same Job
  // back (schedules, logs, files and all) rather than starting a new one.
  const { data: archived } = await sb.from("jobs").select("*").eq("related_opportunity_id", opportunityId).not("archived_at", "is", null)
    .order("archived_at", { ascending: false }).limit(1).maybeSingle();
  if (archived) {
    const status = opportunityStageToJobStatus(opp.stage);
    await sb.from("jobs").update({
      archived_at: null, ...(status ? { status } : {}),
      ...((await isFeatureEnabled(LIFECYCLE_FLAG)) ? { on_hold_at: null, on_hold_reason: null, on_hold_until: null, on_hold_from: null, ...(status !== "closed" ? { closed_on: null, warranty_start_date: null, warranty_months: null } : {}) } : {}),
    }).eq("id", archived.id);
    await logJobActivity(archived.id, "restored", `Moved forward from Pre-Con again (${opp.job_number ?? "opportunity"})`, actor);
    await seedJobContacts(archived.id as string, opportunityId, opp.contact_id ?? null);
    return { ...(archived as Job), archived_at: null, ...(status ? { status } : {}) } as Job;
  }

  const draft: JobDraft = {
    job_name: overrides.job_name || opp.opportunity_name || "New Job",
    related_opportunity_id: opportunityId,
    related_lead_id: opp.contact_id ?? null,
    status: opportunityStageToJobStatus(opp.stage),
    street_address: opp.project_address ?? null,
    city: opp.city ?? null,
    state: opp.state ?? null,
    zip_code: opp.zip_code ?? null,
    contract_price: opp.contract_value ?? opp.estimated_project_value ?? null,
    internal_notes: opp.notes ?? null,
    ...overrides,
  };
  // The job takes its own YY_### in front of its name, and the name starts with
  // the pipeline number (YY_###) it has had since the deal entered the
  // Pipeline: 26_014 + 26_059_Smith Residence. Legacy CM-YYYY-#### aren't added.
  const pipelineNo = /^\d{2}_\d{3}$/.test(opp.job_number ?? "") ? (opp.job_number as string) : null;
  if (pipelineNo && !draft.job_name.trim().startsWith(pipelineNo)) {
    draft.job_name = `${pipelineNo}_${draft.job_name.trim().replace(/^\d{2}_\d{3}[\s_\-–—]*/, "")}`;
  }
  const job = await createJob(draft, actor);

  // Schedules the deal or Pre-Con record had now belong to the job.
  {
    const { data: deals } = await sb.from("deals").select("id").eq("opportunity_id", opportunityId);
    const { moveSchedulesToJob } = await import("@/lib/schedules/data");
    await moveSchedulesToJob([{ type: "precon", id: opportunityId }, ...(deals ?? []).map((d) => ({ type: "deal" as const, id: d.id as string }))], job.id, actor);
  }

  // Keep the pipeline number (or a legacy CM-YYYY-####) on the job too, so the
  // deal → Pre-Con → job chain shares one traceable number.
  if (opp.job_number) {
    await sb.from("jobs").update({ lead_number: opp.job_number }).eq("id", job.id);
    (job as Job).lead_number = opp.job_number;
  }

  // Seed the client list from the opportunity's contact and every contact on its deal.
  await seedJobContacts(job.id, opportunityId, opp.contact_id ?? null);
  await logJobActivity(job.id, "converted_from_opportunity", `Promoted from opportunity ${opp.job_number ?? opportunityId}`, actor);
  // An anticipated projection for this opportunity (or its deal) becomes the job's.
  await linkOpportunityToJob(opportunityId, job.id, job.contract_price ?? null, actor);
  return job;
}

/** Clients for a job promoted from Pre-Con: the Pre-Con record's contact (primary)
 *  plus every contact on the deal it came from. Existing rows are left alone, so
 *  nobody is added twice. */
async function seedJobContacts(jobId: string, opportunityId: string, primaryContactId: string | null): Promise<void> {
  const sb = getSupabaseAdmin();
  const want = new Map<string, boolean>(); // contact id → primary
  if (primaryContactId) want.set(primaryContactId, true);
  const { data: deals } = await sb.from("deals").select("id, contact_id").eq("opportunity_id", opportunityId);
  const dealIds = (deals ?? []).map((d) => d.id as string);
  for (const d of deals ?? []) if (d.contact_id && !want.has(d.contact_id as string)) want.set(d.contact_id as string, !primaryContactId);
  if (dealIds.length) {
    const { data: dc } = await sb.from("deal_contacts").select("contact_id").in("deal_id", dealIds);
    for (const r of dc ?? []) if (r.contact_id && !want.has(r.contact_id as string)) want.set(r.contact_id as string, false);
  }
  if (!want.size) return;
  const { data: have } = await sb.from("job_contacts").select("contact_id, is_primary").eq("job_id", jobId);
  const already = new Set((have ?? []).map((h) => h.contact_id as string));
  const hasPrimary = (have ?? []).some((h) => h.is_primary);
  const rows = [...want.entries()].filter(([id]) => !already.has(id))
    .map(([contact_id, primary]) => ({ job_id: jobId, contact_id, role: "client", is_primary: primary && !hasPrimary }));
  if (rows.length) await sb.from("job_contacts").insert(rows);
}

// ─── Create from template ──────────────────────────────────────
// Copies SAFE template data only (job details, settings, group/type, schedule
// shape). Never copies invoices, payments, actual costs, daily logs, messages,
// change orders, or warranty history (doc §Template Import Should Not Copy).
export async function createJobFromTemplate(
  templateId: string,
  input: { job_name: string; job_group_id?: string | null; job_type_id?: string | null; projected_start_date?: string | null; turn_schedule_online?: boolean; contract_type?: string | null; contact_id?: string | null; accounting_customer_id?: string | null; status?: JobStatus },
  actor?: Actor,
): Promise<Job> {
  const sb = getSupabaseAdmin();
  const { data: tpl } = await sb.from("jobs").select("*").eq("id", templateId).maybeSingle();
  if (!tpl) throw new JobError("Template not found.", 404);
  const { data: tplSettings } = await sb.from("job_settings").select("*").eq("job_id", templateId).maybeSingle();

  const draft: JobDraft = {
    job_name: input.job_name,
    is_template: false,
    source_template_id: templateId,
    status: input.status ?? "draft",
    job_type_id: input.job_type_id ?? tpl.job_type_id ?? null,
    job_group_id: input.job_group_id ?? tpl.job_group_id ?? null,
    contract_type: (input.contract_type as JobDraft["contract_type"]) ?? tpl.contract_type ?? null,
    projected_start_date: input.projected_start_date ?? null,
    schedule_color: tpl.schedule_color ?? null,
    work_days: tpl.work_days ?? null,
    internal_notes: tpl.internal_notes ?? null,
    vendor_notes: tpl.vendor_notes ?? null,
    accounting_customer_id: input.accounting_customer_id ?? null,
  };
  const job = await createJob(draft, actor);

  // Copy safe advanced settings from the template.
  if (tplSettings) {
    const { id: _id, job_id: _j, updated_at: _u, ...safe } = tplSettings as JobSettings & Record<string, unknown>;
    void _id; void _j; void _u;
    await upsertJobSettings(job.id, { ...safe, schedule_online: !!input.turn_schedule_online });
  } else {
    await upsertJobSettings(job.id, { schedule_online: !!input.turn_schedule_online });
  }
  if (input.contact_id) {
    await sb.from("job_contacts").insert({ job_id: job.id, contact_id: input.contact_id, role: "client", is_primary: true }).select("id").maybeSingle();
  }
  await logJobActivity(job.id, "created_from_template", `Created from template ${tpl.job_name}`, actor);
  return job;
}

// ─── Price summary ─────────────────────────────────────────────
// Assembles the printable price summary. Change orders and invoices are
// placeholders (empty) until those modules/tables exist — the contract price
// still drives the grand total. See docs/features/cmi-jobs-implementation.md.
export async function buildPriceSummary(jobId: string): Promise<PriceSummary> {
  const sb = getSupabaseAdmin();
  const job = await getJobBasic(jobId);
  if (!job) throw new JobError("Job not found.", 404);
  const contract_price = job.contract_price ?? 0;

  // Approved change orders + all invoices for this job feed the summary.
  const [{ data: cos }, { data: invs }] = await Promise.all([
    sb.from("change_orders").select("title,amount,co_date,approved_date,status").eq("job_id", jobId).eq("status", "approved").order("co_date"),
    sb.from("invoices").select("invoice_number,issue_date,due_date,amount,amount_paid,status").eq("job_id", jobId).neq("status", "void").order("issue_date"),
  ]);

  const change_orders: PriceSummary["change_orders"] = (cos ?? []).map((c) => ({
    title: c.title ?? "Change Order", date: c.approved_date ?? c.co_date ?? "", price: Number(c.amount ?? 0), status: c.status ?? "approved",
  }));
  const invoices: PriceSummary["invoices"] = (invs ?? []).map((i) => ({
    number: i.invoice_number ?? "—", date: i.issue_date ?? "", due_date: i.due_date ?? "",
    amount: Number(i.amount ?? 0), paid: Number(i.amount_paid ?? 0), balance: Number(i.amount ?? 0) - Number(i.amount_paid ?? 0), status: i.status ?? "draft",
  }));

  const approved_change_orders_total = change_orders.reduce((s, c) => s + c.price, 0);
  const invoice_total = invoices.reduce((s, i) => s + i.amount, 0);
  const invoice_paid_total = invoices.reduce((s, i) => s + i.paid, 0);
  const invoice_balance_total = invoices.reduce((s, i) => s + i.balance, 0);
  const grand_total = contract_price + approved_change_orders_total;
  return { job, contract_price, change_orders, invoices, approved_change_orders_total, invoice_total, invoice_paid_total, invoice_balance_total, grand_total };
}

async function getJobBasic(id: string): Promise<Job | null> {
  const { data, error } = await getSupabaseAdmin().from("jobs").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Job) ?? null;
}
