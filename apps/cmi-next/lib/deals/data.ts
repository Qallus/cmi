// Data-access layer for the Pipeline (deals) early funnel. All access goes
// through the service-role client (RLS is deny-by-default; role gating lives in
// the API routes), matching lib/pipeline/data.ts.
import { bringBackTo } from "@/lib/jobs/lifecycle";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { dealValueMid, formatDealRange, hasRange } from "./value";
import { createOpportunity, getOpportunity, setOpportunityArchived, notePreconMove, liveJobOppIds } from "@/lib/pipeline/data";
import { linkDealToOpportunity } from "@/lib/projections/links";
import { geocodeAddress } from "@/lib/jobs/geocode";
import { notifyDealOwner, notifyTaskAssignee } from "@/lib/notifications/assignments";
import { requiredFieldsForStage, DEAL_STAGE_META, DEAL_STAGES } from "./stages";
import { isPipelineNumber, nameFromTitle, titleFor } from "./numbering";
import type {
  Actor, Activity, ActivityDraft, Deal, DealChecklistItem, DealChecklistProgress, DealDraft, DealSourceType,
  DealStage, DealStageHistoryRow, DealTask, DealTaskDraft,
} from "./types";

// Server-managed fields are never accepted from callers.
function sanitizeDraft<T extends Record<string, unknown>>(draft: Partial<T>): Partial<T> {
  const clone = { ...draft } as Record<string, unknown>;
  // Archive state moves through archiveDeal/unarchiveDeal, never a PATCH body.
  for (const k of ["id", "opportunity_id", "job_number", "created_at", "updated_at", "archived_at", "archived_by", "on_hold_at", "on_hold_reason", "on_hold_until", "on_hold_from"]) delete clone[k];
  return clone as Partial<T>;
}

// Best-effort geocode + full_address when address parts are present and no
// explicit coordinates were provided. Mirrors the jobs geocode-on-save behavior.
async function withGeocode(draft: Partial<Deal>): Promise<Partial<Deal>> {
  const hasAddressPart = draft.street_address || draft.city || draft.state || draft.zip;
  if (!hasAddressPart) return draft;
  const out: Partial<Deal> = { ...draft };
  out.full_address = [draft.street_address, [draft.city, draft.state].filter(Boolean).join(", "), draft.zip]
    .map((p) => (p ?? "").trim()).filter(Boolean).join(", ") || null;
  if (draft.latitude == null && draft.longitude == null) {
    const geo = await geocodeAddress({ street_address: draft.street_address, city: draft.city, state: draft.state, zip_code: draft.zip });
    if (geo) { out.latitude = geo.latitude; out.longitude = geo.longitude; }
  }
  return out;
}

// ─── Deals CRUD ───────────────────────────────────────────────────
/** Archived deals are hidden from the board unless explicitly asked for. */
export async function loadDeals(opts: { includeArchived?: boolean } = {}): Promise<Deal[]> {
  const supabase = getSupabaseAdmin();
  let q = supabase
    .from("deals")
    .select("*")
    .order("last_activity_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (!opts.includeArchived) q = q.is("archived_at", null);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as Deal[];
}

export async function getDeal(id: string): Promise<Deal | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from("deals").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Deal) ?? null;
}

export async function createDeal(draft: DealDraft, actor?: Actor): Promise<Deal> {
  const supabase = getSupabaseAdmin();
  const stage = (draft.stage ?? "new_working") as DealStage;
  const insert = { ...(await withGeocode(sanitizeDraft(draft))), stage, created_by: actor?.id ?? null, updated_by: actor?.id ?? null };
  const { data, error } = await supabase.from("deals").insert(insert).select().single();
  if (error) throw new Error(error.message);
  const created = data as Deal;
  await recordStageChange(created.id, created.job_number, null, created.stage, actor, "Deal created");
  await notifyDealOwner(created, actor?.id, null);
  return created;
}

// `actor` is stamped onto updated_by so the change log can attribute the edit.
export async function updateDeal(id: string, patch: Partial<DealDraft>, actor?: Actor): Promise<Deal> {
  const supabase = getSupabaseAdmin();
  // Re-geocode only when an address field is part of this update.
  const addressTouched = ["street_address", "city", "state", "zip"].some((k) => k in patch);
  // Read the outgoing owner before the write so a re-assignment can be told
  // apart from a save that merely happened to include owner_id unchanged.
  const previousOwner = "owner_id" in patch
    ? (await supabase.from("deals").select("owner_id").eq("id", id).maybeSingle()).data?.owner_id ?? null
    : undefined;
  if (patch.stage === "on_hold") throw new StageChangeError("Use Put on hold, so the reason is kept.");
  const clean = sanitizeDraft(patch);
  const finalPatch = addressTouched ? await withGeocode({ ...clean, latitude: null, longitude: null }) : clean;
  if (actor?.id) (finalPatch as Record<string, unknown>).updated_by = actor.id;
  const { data, error } = await supabase
    .from("deals")
    .update(finalPatch)
    .eq("id", id)
    .select()
    .single();
  if (error) throw new Error(error.message);
  const updated = data as Deal;
  if (previousOwner !== undefined) await notifyDealOwner(updated, actor?.id, previousOwner);
  return updated;
}

export class DealRenameError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

/**
 * Correct a deal's pipeline number and name together (title = "26_058_Name",
 * deals.job_number = "26_058"). The number must be YY_### and not belong to
 * another deal or Pre-Con record; the counter is moved past it so it is never
 * issued again. A linked Pre-Con record carrying the old number is renumbered
 * too. A Job already made from it keeps its own name, which is returned so the
 * screen can say so. The change is logged on the deal's timeline.
 */
export async function renameDeal(
  id: string,
  input: { job_number: string; name: string },
  actor?: Actor,
): Promise<{ deal: Deal; job: { id: string; job_name: string } | null }> {
  const supabase = getSupabaseAdmin();
  const number = String(input.job_number ?? "").trim();
  const name = nameFromTitle(String(input.name ?? ""));
  if (!isPipelineNumber(number)) throw new DealRenameError("The number must look like 26_058 (two-digit year, underscore, three digits).");
  if (!name) throw new DealRenameError("Add a name after the number.");

  const { data: current, error: readErr } = await supabase.from("deals").select("id, title, job_number, opportunity_id").eq("id", id).maybeSingle();
  if (readErr) throw new Error(readErr.message);
  if (!current) throw new DealRenameError("Deal not found.", 404);

  if (number !== current.job_number) {
    const [{ data: otherDeal }, { data: otherOpp }] = await Promise.all([
      supabase.from("deals").select("id, title").eq("job_number", number).neq("id", id).limit(1).maybeSingle(),
      supabase.from("pipeline_opportunities").select("id, opportunity_name").eq("job_number", number).limit(1).maybeSingle(),
    ]);
    if (otherDeal) throw new DealRenameError(`${number} is already used by “${otherDeal.title}”.`, 409);
    if (otherOpp && otherOpp.id !== current.opportunity_id) throw new DealRenameError(`${number} is already used by the Pre-Con project “${otherOpp.opportunity_name}”.`, 409);
  }

  const title = titleFor(number, name);
  const { data, error } = await supabase.from("deals")
    .update({ job_number: number, title, ...(actor?.id ? { updated_by: actor.id } : {}) })
    .eq("id", id).select().single();
  if (error) throw new Error(error.message);
  // Hand-set numbers move the counter past them, like typed ones (see 2026-10-30_pipeline_numbers.sql).
  await supabase.rpc("note_pipeline_number", { num: number });

  // The Pre-Con record made from this deal shares its number.
  let job: { id: string; job_name: string } | null = null;
  if (current.opportunity_id) {
    const { data: opp } = await supabase.from("pipeline_opportunities").select("id, job_number, opportunity_name").eq("id", current.opportunity_id).maybeSingle();
    if (opp && (opp.job_number === current.job_number || !opp.job_number)) {
      await supabase.from("pipeline_opportunities")
        .update({ job_number: number, opportunity_name: titleFor(number, opp.opportunity_name ?? name) })
        .eq("id", opp.id);
    }
    const { data: linkedJob } = await supabase.from("jobs").select("id, job_name").eq("related_opportunity_id", current.opportunity_id).is("archived_at", null).maybeSingle();
    job = (linkedJob as { id: string; job_name: string } | null) ?? null;
  }

  const changes = [
    current.job_number !== number ? `number ${current.job_number ?? "(none)"} → ${number}` : null,
    current.title !== title ? `name “${current.title}” → “${title}”` : null,
  ].filter(Boolean);
  if (changes.length) {
    await logActivity({ type: "note", deal_id: id, summary: "Deal number / name corrected", body: `Changed ${changes.join(" and ")}.`, metadata: { from_number: current.job_number, to_number: number, from_title: current.title, to_title: title } }, actor)
      .catch(() => undefined);
  }
  return { deal: data as Deal, job };
}

/**
 * Archive leaves the active pipeline but keeps the record, its activities,
 * tasks and stage history, so it can be restored. Permanent removal is
 * deleteDeal(), which is Super-Admin only at the route.
 */
export async function archiveDeal(id: string, actor?: Actor): Promise<Deal> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("deals")
    .update({ archived_at: new Date().toISOString(), archived_by: actor?.id ?? null, updated_by: actor?.id ?? null })
    .eq("id", id).select().single();
  if (error) throw new Error(error.message);
  return data as Deal;
}

export async function unarchiveDeal(id: string, actor?: Actor): Promise<Deal> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("deals")
    .update({ archived_at: null, archived_by: null, updated_by: actor?.id ?? null })
    .eq("id", id).select().single();
  if (error) throw new Error(error.message);
  return data as Deal;
}

/**
 * Copy a deal as a fresh lead. The client, address, value and notes carry
 * over; anything earned by the original — its job number, Pre-Con handoff,
 * stage, activity and tasks — does not.
 */
export async function duplicateDeal(id: string, actor?: Actor): Promise<Deal> {
  const source = await getDeal(id);
  if (!source) throw new Error("Deal not found.");

  const {
    id: _id, job_number: _jn, opportunity_id: _oid, created_at: _ca, updated_at: _ua,
    created_by: _cb, updated_by: _ub, archived_at: _aa, archived_by: _ab,
    last_activity_at: _la, stage: _stage, source_type: _st, source_id: _si,
    ...carried
  } = source as Deal & Record<string, unknown>;

  return createDeal(
    { ...(carried as Partial<DealDraft>), title: `${source.title} (copy)`, stage: "new_working" } as DealDraft,
    actor,
  );
}

export async function deleteDeal(id: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("deals").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export class StageChangeError extends Error {
  status: number;
  missing: string[];
  constructor(message: string, missing: string[] = [], status = 422) {
    super(message);
    this.missing = missing;
    this.status = status;
  }
}

// Move a deal to a new stage. The early funnel allows free movement between
// stages; the only guard is that lost_on_hold requires a lost_reason. Moving
// into closed_won triggers the Pre-Con handoff (once).
export async function changeStage(
  id: string,
  to: DealStage,
  patch: Partial<DealDraft> = {},
  actor?: Actor,
  note?: string | null,
): Promise<Deal> {
  const current = await getDeal(id);
  if (!current) throw new StageChangeError("Deal not found.", [], 404);

  if (to === "on_hold") throw new StageChangeError("Use Put on hold, so the reason is kept.");

  const merged = { ...current, ...patch } as Deal;
  const missing = requiredFieldsForStage(to).filter((f) => {
    const v = merged[f];
    return v === null || v === undefined || v === "";
  }) as string[];
  if (missing.length) {
    throw new StageChangeError(
      `Moving to "${DEAL_STAGE_META[to].label}" requires: ${missing.join(", ")}.`,
      missing,
    );
  }

  // One home per project (lib/handoff/home.ts). Moving a won deal back into the
  // Pipeline takes its project out of Pre-Con, but not out of Jobs: that has to
  // be moved back to Pre-Con first.
  const leavingWon = current.stage === "closed_won" && to !== "closed_won" && !!current.opportunity_id;
  const opp = leavingWon || (to === "closed_won" && current.opportunity_id) ? await getOpportunity(current.opportunity_id!) : null;
  if (leavingWon && opp && !opp.archived_at && (await liveJobOppIds()).has(opp.id)) {
    throw new StageChangeError("This project is in Jobs. Move it back to Pre-Con first, then back to the Pipeline.", [], 409);
  }

  const from = current.stage;
  const updated = await updateDeal(id, { ...sanitizeDraft(patch), stage: to }, actor);
  if (from === "on_hold") {
    await getSupabaseAdmin().from("deals").update(HOLD_CLEARED).eq("id", id);
    Object.assign(updated, HOLD_CLEARED);
  }
  await recordStageChange(id, updated.job_number, from, to, actor, note);

  if (leavingWon && opp && !opp.archived_at) {
    // Its Pre-Con record is put away (kept, with its number) until it's won again.
    await setOpportunityArchived(opp.id, true);
    await notePreconMove(opp.id, opp.job_number, opp.stage, opp.stage, actor, `Moved back to the Pipeline (${DEAL_STAGE_META[to].label})`);
  }
  // Pre-Con handoff: first time a deal reaches closed_won, mint the opportunity.
  if (to === "closed_won" && !current.opportunity_id) {
    return closeWonToPreCon(updated, actor);
  }
  // Won again after a move back: the same Pre-Con record comes back.
  if (to === "closed_won" && opp?.archived_at) {
    await setOpportunityArchived(opp.id, false);
    await notePreconMove(opp.id, opp.job_number, opp.stage, opp.stage, actor, "Back from the Pipeline (Closed Won again)");
  }
  return updated;
}

const HOLD_CLEARED = { on_hold_at: null, on_hold_reason: null, on_hold_until: null, on_hold_from: null };

/** Put a deal on hold: it leaves the Pipeline board for the On Hold page. */
export async function holdDeal(id: string, input: { reason: string; until?: string | null }, actor?: Actor): Promise<Deal> {
  const reason = input.reason.trim().slice(0, 500);
  if (!reason) throw new StageChangeError("Give a reason for putting this deal on hold.");
  const current = await getDeal(id);
  if (!current) throw new StageChangeError("Deal not found.", [], 404);
  if (current.stage === "on_hold") throw new StageChangeError("This deal is already on hold.", [], 409);
  if (current.stage === "closed_won") throw new StageChangeError("This deal has moved to Pre-Con, so it can't be put on hold here.", [], 409);
  const { data, error } = await getSupabaseAdmin().from("deals").update({
    stage: "on_hold", on_hold_at: new Date().toISOString(), on_hold_reason: reason, on_hold_until: input.until ?? null, on_hold_from: current.stage,
    updated_by: actor?.id ?? null,
  }).eq("id", id).eq("stage", current.stage).select().maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new StageChangeError("This deal just changed. Reload and try again.", [], 409);
  await recordStageChange(id, current.job_number, current.stage, "on_hold", actor, reason);
  return data as Deal;
}

/** On Hold → where the deal was, or `stage`. */
export async function bringBackDeal(id: string, stage: string | null, actor?: Actor): Promise<Deal> {
  const deal = await getDeal(id);
  if (!deal) throw new StageChangeError("Deal not found.", [], 404);
  if (deal.stage !== "on_hold") throw new StageChangeError("This deal isn't on hold.", [], 409);
  const allowed = DEAL_STAGES.filter((s) => DEAL_STAGE_META[s].open);
  if (stage && !allowed.includes(stage as DealStage)) throw new StageChangeError("A deal can't be brought back to that stage.");
  const to = (stage ?? bringBackTo(deal.on_hold_from, allowed, "new_working")) as DealStage;
  return changeStage(id, to, {}, actor, "Brought back from On Hold");
}

async function recordStageChange(
  dealId: string, jobNumber: string | null, from: string | null, to: string,
  actor?: Actor, note?: string | null,
): Promise<void> {
  const supabase = getSupabaseAdmin();
  await supabase.from("deal_stage_history").insert({
    deal_id: dealId,
    job_number: jobNumber,
    from_stage: from,
    to_stage: to,
    changed_by: actor?.name ?? null,
    changed_by_id: actor?.id ?? null,
    note: note ?? null,
  });
}

export async function loadStageHistory(dealId: string): Promise<DealStageHistoryRow[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("deal_stage_history")
    .select("*")
    .eq("deal_id", dealId)
    .order("changed_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as DealStageHistoryRow[];
}

// ─── Pre-Con handoff ──────────────────────────────────────────────
// On closed_won, create the pipeline_opportunities (Pre-Con) record via the
// existing pipeline layer, then back-link it onto the deal. A deal is numbered
// when it is created (DB trigger), and Pre-Con keeps that number so the deal,
// opportunity and job share one. Older deals without one get a fresh number.
export async function closeWonToPreCon(deal: Deal, actor?: Actor): Promise<Deal> {
  const opp = await createOpportunity(
    {
      opportunity_name: deal.title,
      contact_id: deal.contact_id ?? null,
      estimated_project_value: dealValueMid(deal),
      estimated_budget_range: hasRange(deal) ? formatDealRange(deal) : null,
      source: deal.source ?? null,
      referral_source: deal.referral_source ?? null,
      notes: deal.notes ?? null,
      assigned_owner_id: deal.owner_id ?? null,
      stage: "opportunity",
    },
    actor,
    deal.job_number,
  );
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("deals")
    .update({ opportunity_id: opp.id, job_number: opp.job_number })
    .eq("id", deal.id)
    .select()
    .single();
  if (error) throw new Error(error.message);
  // A deal already in Projections follows the work into Pre-Con.
  await linkDealToOpportunity(deal.id, opp.id, actor);
  return data as Deal;
}

// ─── Add to Pipeline (from Contact / Quote / Form submission) ─────
async function findDealBySource(sourceType: DealSourceType, sourceId: string): Promise<Deal | null> {
  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("deals")
    .select("*")
    .eq("source_type", sourceType)
    .eq("source_id", sourceId)
    .maybeSingle();
  return (data as Deal) ?? null;
}

export type AddResult = { deal: Deal; created: boolean };

export async function addContactToPipeline(contactId: string, overrides: Partial<DealDraft>, actor?: Actor): Promise<AddResult> {
  const existing = await findDealBySource("contact", contactId);
  if (existing) return { deal: existing, created: false };

  const supabase = getSupabaseAdmin();
  const { data: contact } = await supabase.from("contacts").select("*").eq("id", contactId).maybeSingle();
  if (!contact) throw new Error("Contact not found.");
  const name = `${contact.first_name ?? ""} ${contact.last_name ?? ""}`.trim() || contact.company || "New Deal";

  const deal = await createDeal({
    title: overrides.title || `${name} — Project`,
    contact_id: contact.id,
    source_type: "contact",
    source_id: contact.id,
    source: contact.source ?? null,
    street_address: contact.address ?? null,
    city: contact.city ?? null,
    state: contact.state ?? null,
    zip: contact.zip ?? null,
    ...overrides,
  }, actor);
  return { deal, created: true };
}

export async function addQuoteToPipeline(quoteId: string, overrides: Partial<DealDraft>, actor?: Actor): Promise<AddResult> {
  const existing = await findDealBySource("quote", quoteId);
  if (existing) return { deal: existing, created: false };

  const supabase = getSupabaseAdmin();
  const { data: quote } = await supabase.from("quotes").select("*").eq("id", quoteId).maybeSingle();
  if (!quote) throw new Error("Quote not found.");

  const deal = await createDeal({
    title: overrides.title || quote.name || "New Deal",
    contact_id: quote.contact_id ?? null,
    source_type: "quote",
    source_id: quote.id,
    source: quote.source ?? null,
    estimated_value: quote.estimated_value ?? null,
    ...overrides,
  }, actor);
  return { deal, created: true };
}

export async function addSubmissionToPipeline(submissionId: string, overrides: Partial<DealDraft>, actor?: Actor): Promise<AddResult> {
  const existing = await findDealBySource("contact_submission", submissionId);
  if (existing) return { deal: existing, created: false };

  const supabase = getSupabaseAdmin();
  const { data: sub } = await supabase.from("contact_submissions").select("*").eq("id", submissionId).maybeSingle();
  if (!sub) throw new Error("Form submission not found.");
  const name = `${sub.first_name ?? ""} ${sub.last_name ?? ""}`.trim() || "New Deal";

  const deal = await createDeal({
    title: overrides.title || `${name} — ${sub.subject || "Inquiry"}`,
    contact_id: sub.contact_id ?? null,
    source_type: "contact_submission",
    source_id: sub.id,
    source: sub.how_heard ?? "website",
    notes: sub.message ?? null,
    street_address: [sub.address_line1, sub.address_line2].filter(Boolean).join(", ") || null,
    city: sub.city ?? null,
    state: sub.state ?? null,
    zip: sub.zip ?? null,
    ...overrides,
  }, actor);
  return { deal, created: true };
}

// ─── Activities (touch log) + optional next task ──────────────────
export async function loadActivities(filter: { dealId?: string; contactId?: string; jobId?: string }): Promise<Activity[]> {
  const supabase = getSupabaseAdmin();
  let q = supabase.from("activities").select("*").order("occurred_at", { ascending: false });
  if (filter.dealId) q = q.eq("deal_id", filter.dealId);
  if (filter.contactId) q = q.eq("contact_id", filter.contactId);
  if (filter.jobId) q = q.eq("job_id", filter.jobId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as Activity[];
}

// Log an activity and bump the deal's last_activity_at. Optionally spawn the
// next task in the same call (quick-entry form, spec §8).
export async function logActivity(
  draft: ActivityDraft,
  actor?: Actor,
  nextTask?: { title: string; assigned_to?: string | null; due_at?: string | null } | null,
): Promise<{ activity: Activity; task: DealTask | null }> {
  const supabase = getSupabaseAdmin();
  const insert = {
    ...draft,
    created_by: actor?.id ?? draft.created_by ?? null,
    created_by_name: actor?.name ?? draft.created_by_name ?? null,
    occurred_at: draft.occurred_at ?? new Date().toISOString(),
    metadata: draft.metadata ?? {},
  };
  const { data, error } = await supabase.from("activities").insert(insert).select().single();
  if (error) throw new Error(error.message);
  const activity = data as Activity;

  if (activity.deal_id) {
    await supabase.from("deals").update({ last_activity_at: activity.occurred_at }).eq("id", activity.deal_id);
  }

  let task: DealTask | null = null;
  if (nextTask?.title) {
    task = await createDealTask({
      deal_id: activity.deal_id,
      contact_id: activity.contact_id,
      title: nextTask.title,
      assigned_to: nextTask.assigned_to ?? null,
      due_at: nextTask.due_at ?? null,
      created_from_activity_id: activity.id,
    }, actor);
  }
  return { activity, task };
}

// ─── Deal tasks ───────────────────────────────────────────────────
export async function loadDealTasks(
  filter: { dealId?: string; contactId?: string; interviewId?: string; assignedTo?: string; openOnly?: boolean },
): Promise<DealTask[]> {
  const supabase = getSupabaseAdmin();
  let q = supabase.from("deal_tasks").select("*").order("due_at", { ascending: true, nullsFirst: false });
  if (filter.dealId) q = q.eq("deal_id", filter.dealId);
  if (filter.contactId) q = q.eq("contact_id", filter.contactId);
  if (filter.interviewId) q = q.eq("interview_id", filter.interviewId);
  if (filter.assignedTo) q = q.eq("assigned_to", filter.assignedTo);
  if (filter.openOnly) q = q.is("completed_at", null);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as DealTask[];
}

export async function createDealTask(draft: DealTaskDraft, actor?: Actor): Promise<DealTask> {
  const supabase = getSupabaseAdmin();
  const insert = { ...draft, created_by: actor?.id ?? draft.created_by ?? null };
  const { data, error } = await supabase.from("deal_tasks").insert(insert).select().single();
  if (error) throw new Error(error.message);
  const created = data as DealTask;
  await notifyTaskAssignee(created, actor?.id, null);
  return created;
}

export async function deleteDealTask(id: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("deal_tasks").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export async function updateDealTask(id: string, patch: Partial<DealTaskDraft>, actor?: Actor): Promise<DealTask> {
  const supabase = getSupabaseAdmin();
  const previousAssignee = "assigned_to" in patch
    ? (await supabase.from("deal_tasks").select("assigned_to").eq("id", id).maybeSingle()).data?.assigned_to ?? null
    : undefined;
  const { data, error } = await supabase.from("deal_tasks").update(patch).eq("id", id).select().single();
  if (error) throw new Error(error.message);
  const updated = data as DealTask;
  if (previousAssignee !== undefined) await notifyTaskAssignee(updated, actor?.id, previousAssignee);
  return updated;
}

// ─── Stage checklist progress ─────────────────────────────────────
export async function loadChecklistProgress(dealId: string): Promise<DealChecklistProgress[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from("deal_checklist_progress").select("*").eq("deal_id", dealId);
  if (error) throw new Error(error.message);
  return (data ?? []) as DealChecklistProgress[];
}

// Toggle a checklist item on/off. Completion = a row exists.
export async function setChecklistItem(dealId: string, itemKey: string, done: boolean, actor?: Actor): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (done) {
    const { error } = await supabase
      .from("deal_checklist_progress")
      .upsert({ deal_id: dealId, item_key: itemKey, completed_at: new Date().toISOString(), completed_by: actor?.id ?? null }, { onConflict: "deal_id,item_key" });
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from("deal_checklist_progress").delete().eq("deal_id", dealId).eq("item_key", itemKey);
    if (error) throw new Error(error.message);
  }
}

// ─── Custom (staff-added) checklist items ─────────────────────────
export async function loadChecklistItems(dealId: string): Promise<DealChecklistItem[]> {
  const { data, error } = await getSupabaseAdmin().from("deal_checklist_items").select("*").eq("deal_id", dealId).order("sort_order").order("created_at");
  if (error) throw new Error(error.message);
  return (data ?? []) as DealChecklistItem[];
}
export async function createChecklistItem(dealId: string, input: { label: string; required?: boolean }, actor?: Actor): Promise<DealChecklistItem> {
  const { data, error } = await getSupabaseAdmin().from("deal_checklist_items")
    .insert({ deal_id: dealId, label: input.label.trim(), required: !!input.required, created_by: actor?.id ?? null })
    .select().single();
  if (error) throw new Error(error.message);
  return data as DealChecklistItem;
}
export async function updateChecklistItem(id: string, patch: { label?: string; done?: boolean }, actor?: Actor): Promise<DealChecklistItem> {
  const row: Record<string, unknown> = {};
  if (typeof patch.label === "string") row.label = patch.label.trim();
  if (typeof patch.done === "boolean") { row.completed_at = patch.done ? new Date().toISOString() : null; row.completed_by = patch.done ? (actor?.id ?? null) : null; }
  const { data, error } = await getSupabaseAdmin().from("deal_checklist_items").update(row).eq("id", id).select().single();
  if (error) throw new Error(error.message);
  return data as DealChecklistItem;
}
export async function deleteChecklistItem(id: string): Promise<void> {
  const { error } = await getSupabaseAdmin().from("deal_checklist_items").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

// ─── Activity editing ─────────────────────────────────────────────
// Timeline entries (notes especially) can be corrected after posting. The
// author or an admin may edit; edited_at drives the "(edited)" marker.
export async function getActivity(id: string): Promise<Activity | null> {
  const { data, error } = await getSupabaseAdmin().from("activities").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Activity) ?? null;
}

export async function updateActivity(
  id: string,
  patch: { summary?: string | null; body?: string | null; occurred_at?: string },
  actor: { id: string },
): Promise<Activity> {
  const next: Record<string, unknown> = { edited_at: new Date().toISOString(), edited_by: actor.id };
  if ("summary" in patch) next.summary = patch.summary?.toString().trim() || null;
  if ("body" in patch) next.body = patch.body?.toString().trim() || null;
  if (patch.occurred_at) next.occurred_at = patch.occurred_at;
  const { data, error } = await getSupabaseAdmin().from("activities").update(next).eq("id", id).select().single();
  if (error) throw new Error(error.message);
  return data as Activity;
}

export async function deleteActivity(id: string): Promise<void> {
  const { error } = await getSupabaseAdmin().from("activities").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/**
 * Every active deal id in the board's default order.
 *
 * Used for the previous/next arrows on a deal page when we cannot tell what
 * order the user was looking at — a deep link, a bookmark, a reload. When they
 * arrived by clicking a row, the list hands over its own ordering instead, so
 * the arrows follow whatever sort and filters were on screen.
 */
export async function loadDealOrder(): Promise<string[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("deals")
    .select("id, sort_order, job_number, created_at")
    .is("archived_at", null)
    .limit(1000);
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as { id: string; sort_order: number | null; job_number: string | null; created_at: string }[];
  return rows
    .sort((a, b) => {
      // Hand-placed deals lead, in their chosen order; the rest fall in behind
      // by job number, which is how the list sorts by default.
      const ao = a.sort_order, bo = b.sort_order;
      if (ao !== null && bo !== null && ao !== bo) return ao - bo;
      if (ao !== null && bo === null) return -1;
      if (ao === null && bo !== null) return 1;
      if (a.job_number || b.job_number) {
        if (!a.job_number) return 1;
        if (!b.job_number) return -1;
        return a.job_number.localeCompare(b.job_number, undefined, { numeric: true, sensitivity: "base" });
      }
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    })
    .map((r) => r.id);
}
