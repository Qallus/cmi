// Claude tools for the job lifecycle (Punchlist, On Hold, Long Lead, warranty;
// behind job_lifecycle), plus dashboard edits Claude was missing: team profiles,
// What's New, invoices, weekly reports, projections, event guests, job types.
// Each uses the same function and role check as its dashboard route.
import { canManageSiteContent } from "@/lib/site-content/access";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { isFeatureEnabled } from "@/lib/flags";
import { bringBackJob, createJobGroup, createJobType, loadJobList, updateJob } from "@/lib/jobs/data";
import { LIFECYCLE_FLAG, onBoard, pickableStatuses, canOverridePunch } from "@/lib/jobs/lifecycle";
import { ALL_JOB_STATUSES } from "@/lib/jobs/status";
import type { JobStatus } from "@/lib/jobs/types";
import { arizonaToday, canEditWarranty, cleanDate, cleanMonths } from "@/lib/jobs/warranty";
import { addExtension, loadJobWarranty, loadWarrantyRows, loadWarrantySettings, removeExtension, saveWarrantySettings, setJobWarranty } from "@/lib/jobs/warranty-data";
import { bringBackDeal, getDeal, holdDeal, loadDeals } from "@/lib/deals/data";
import { canWriteDeals } from "@/lib/deals/roles";
import { parkJob } from "@/lib/handoff/move";
import { WRITE_ROLES } from "@/lib/records-io/fields";
import { createTeamMember, updateTeamMember } from "@/lib/team/data";
import type { TeamMemberDraft } from "@/lib/team/types";
import { canManageWhatsNew, DASHBOARD_FLAG } from "@/lib/dashboard/access";
import { deleteNews, updateNews } from "@/lib/dashboard/whats-new";
import { updateInvoice } from "@/lib/invoices/data";
import { deleteReport } from "@/lib/reporting/data";
import { canEditReports, REPORTING_FLAG } from "@/lib/reporting/access";
import { archiveProjection, createAnticipated } from "@/lib/projections/data";
import { canUseProjections, PROJECTIONS_FLAG } from "@/lib/projections/access";
import { removeGuest } from "@/lib/events/data";
import { eventToolsAllowed } from "@/lib/agent/event-tools";
import type { McpCaller } from "./auth";
import type { Preview } from "./actions";
import { resolveJobId } from "./tools-crm";
import type { McpTool } from "./tools";

type Json = Record<string, unknown>;
const obj = (properties: Json = {}, required: string[] = []) => ({ type: "object", properties, required });
const str = (description: string) => ({ type: "string", description });
const num = (description: string) => ({ type: "number", description });
const anyObj = (description: string) => ({ type: "object", additionalProperties: true, description });
const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const sb = () => getSupabaseAdmin();
const actorOf = (c: McpCaller) => ({ id: c.ctx.id, name: c.ctx.displayName || c.ctx.email });
const isAdmin = (c: McpCaller) => ["super_admin", "admin"].includes(c.ctx.role);
const on = () => isFeatureEnabled(LIFECYCLE_FLAG);
const jobWrite = async (c: McpCaller) => WRITE_ROLES.jobs.includes(c.ctx.role) && (await on());
const dealWrite = async (c: McpCaller) => canWriteDeals(c.ctx.role) && (await on());
const warrantyWrite = async (c: McpCaller) => canEditWarranty(c.ctx.role) && (await on());
const jobArg = str("Job id, number or name");

async function row(table: string, id: unknown, label: string): Promise<Json> {
  const { data } = await sb().from(table).select("*").eq("id", s(id)).maybeSingle();
  if (!data) throw new Error(`No ${label} with that id.`);
  return data as Json;
}

// ─── Job lifecycle ───────────────────────────────────────────────────────────

const lifecycle: McpTool[] = [
  {
    name: "cmi_jobs_board",
    title: "Jobs board, on hold",
    description: "The active Jobs board (Pre-Con / Design, Active, Punchlist, Closed) with open punch item counts, and the jobs on hold with reason, check-back date and where each came from.",
    risk: "read",
    available: on,
    inputSchema: () => obj(),
    run: async () => {
      const today = arizonaToday();
      const jobs = await loadJobList();
      const brief = (j: (typeof jobs)[number]) => ({ id: j.id, job_number: j.job_number, job_name: j.job_name, status: j.status, project_managers: j.project_managers, punch: j.punch });
      return { result: {
        board: jobs.filter((j) => onBoard(j, today)).map(brief),
        on_hold: jobs.filter((j) => j.status === "on_hold").map((j) => ({ ...brief(j), reason: j.on_hold_reason, since: j.on_hold_at, check_back: j.on_hold_until, was_in: j.on_hold_from })),
      } };
    },
  },
  {
    name: "cmi_job_status_move",
    title: "Move a job's status",
    description: `Move a job on the board: ${pickableStatuses(ALL_JOB_STATUSES).join(", ")}. Closing starts the warranty. A job with open punch items can't be closed unless an admin says to: then use cmi_job_close_override. For hold, Long Lead and Not Moving Forward use their own tools.`,
    risk: "write",
    available: jobWrite,
    inputSchema: () => obj({ job: jobArg, status: { type: "string", enum: pickableStatuses(ALL_JOB_STATUSES) } }, ["job", "status"]),
    run: async (a, c) => {
      const job = await resolveJobId(a.job);
      const before = await row("jobs", job.id, "job");
      const after = await updateJob(job.id, { status: s(a.status) as JobStatus }, actorOf(c), { role: c.ctx.role });
      return { result: { moved: job.label, from: before.status, to: after.status }, entity: "job", recordId: job.id, before, after };
    },
  },
  {
    name: "cmi_job_close_override",
    title: "Close a job with open punch items",
    description: "Admins only: move a job to Closed even though punch items are still open. The override is logged.",
    risk: "high",
    available: async (c) => canOverridePunch(c.ctx.role) && (await on()),
    inputSchema: () => obj({ job: jobArg }, ["job"]),
    preview: async (a): Promise<Preview> => {
      const job = await resolveJobId(a.job);
      const p = (await loadJobList()).find((j) => j.id === job.id)?.punch;
      return { summary: `Close ${job.label} with ${p?.open ?? 0} punch items still open. Its warranty starts today.`, entity: "job", recordId: job.id };
    },
    execute: async (a, c) => {
      const job = await resolveJobId(a.job);
      const after = await updateJob(job.id, { status: "closed" }, actorOf(c), { role: c.ctx.role, overridePunch: true });
      return { result: { closed: job.label }, entity: "job", recordId: job.id, after };
    },
  },
  {
    name: "cmi_job_hold",
    title: "Put a job on hold or bring it back",
    description: "action hold: needs reason, optional check_back (YYYY-MM-DD). action bring_back: returns it to where it was, or to status.",
    risk: "write",
    available: jobWrite,
    inputSchema: () => obj({ job: jobArg, action: { type: "string", enum: ["hold", "bring_back"] }, reason: str("Why (hold)"), check_back: str("YYYY-MM-DD (hold, optional)"), status: { type: "string", enum: pickableStatuses(ALL_JOB_STATUSES) } }, ["job", "action"]),
    run: async (a, c) => {
      const job = await resolveJobId(a.job);
      const before = await row("jobs", job.id, "job");
      const after = a.action === "hold"
        ? await updateJob(job.id, { status: "on_hold" }, actorOf(c), { role: c.ctx.role, hold: { reason: s(a.reason), until: cleanDate(a.check_back) } })
        : await bringBackJob(job.id, s(a.status) || null, actorOf(c), c.ctx.role);
      return { result: { job: job.label, status: after.status }, entity: "job", recordId: job.id, before, after };
    },
  },
  {
    name: "cmi_job_park",
    title: "Move a job to Long Lead or Not Moving Forward",
    description: "Send a job back to Pre-Con. long_lead needs reason (waiting_on_financing, waiting_on_design, future_purchase, planning_for_next_year, timing_not_right, client_not_ready, other), expected_start and follow_up. not_moving_forward needs reason (not_feasible, outside_budget, chose_another_builder, cancelled, on_hold_indefinitely, client_unresponsive, scope_not_aligned, timeline_not_aligned, not_ideal_project_type, duplicate, other). The job is archived with everything kept.",
    risk: "high",
    available: jobWrite,
    inputSchema: () => obj({ job: jobArg, to: { type: "string", enum: ["long_lead", "not_moving_forward"] }, reason: str("Reason"), expected_start: str("YYYY-MM-DD"), follow_up: str("YYYY-MM-DD") }, ["job", "to", "reason"]),
    preview: async (a): Promise<Preview> => {
      const job = await resolveJobId(a.job);
      return { summary: `Take ${job.label} out of Jobs and put it in Pre-Con as ${a.to === "long_lead" ? "Long Lead" : "Not Moving Forward"}. The job is archived; nothing is deleted.`, details: { reason: a.reason, expected_start: a.expected_start, follow_up: a.follow_up }, entity: "job", recordId: job.id };
    },
    execute: async (a, c) => {
      const job = await resolveJobId(a.job);
      const r = await parkJob(job.id, a, actorOf(c));
      return { result: { moved: job.label, precon_id: r.opportunityId }, entity: "job", recordId: job.id };
    },
  },
  {
    name: "cmi_deal_hold",
    title: "Put a deal on hold or bring it back",
    description: "List held deals (action list), put one on hold (action hold: needs id and reason, optional check_back YYYY-MM-DD), or bring one back (action bring_back: to where it was, or to stage).",
    risk: "write",
    available: dealWrite,
    inputSchema: () => obj({ action: { type: "string", enum: ["list", "hold", "bring_back"] }, id: str("Deal id"), reason: str("Why"), check_back: str("YYYY-MM-DD"), stage: str("Stage to bring it back to") }, ["action"]),
    run: async (a, c) => {
      if (a.action === "list") return { result: { on_hold: (await loadDeals()).filter((d) => d.stage === "on_hold") } };
      const before = await getDeal(s(a.id));
      const after = a.action === "hold" ? await holdDeal(s(a.id), { reason: s(a.reason), until: cleanDate(a.check_back) }, actorOf(c)) : await bringBackDeal(s(a.id), s(a.stage) || null, actorOf(c));
      return { result: { deal: after.title, stage: after.stage }, entity: "deal", recordId: after.id, before, after };
    },
  },
  {
    name: "cmi_warranty",
    title: "Warranties",
    description: "With job: that job's warranty dates, length, extensions, end date and claims. Without: every closed job with its coverage (state active, expired or needs_dates), days left and open claims, plus the standard length.",
    risk: "read",
    available: on,
    inputSchema: () => obj({ job: jobArg, state: { type: "string", enum: ["active", "expired", "needs_dates"] } }),
    run: async (a) => {
      if (s(a.job)) return { result: (await loadJobWarranty((await resolveJobId(a.job)).id)) as unknown as Json };
      const rows = (await loadWarrantyRows()).filter((r) => !s(a.state) || r.coverage.state === a.state);
      return { result: { standard: await loadWarrantySettings(), jobs: rows.map((r) => ({ id: r.id, job_number: r.job_number, job_name: r.job_name, closed_on: r.closed_on, starts: r.warranty_start_date, ...r.coverage, open_claims: r.open_claims })) } };
    },
  },
  {
    name: "cmi_warranty_coverage_update",
    title: "Change a warranty",
    description: "Super Admin: change a closed job's closed_on, warranty_start_date (YYYY-MM-DD) or warranty_months; add an extension (extend_months, purchased_on, note) or remove one (remove_extension id). Clients can send claims while covered, so this previews first.",
    risk: "high",
    available: warrantyWrite,
    inputSchema: () => obj({ job: jobArg, changes: anyObj("closed_on, warranty_start_date, warranty_months"), extend_months: num("Months to add"), purchased_on: str("YYYY-MM-DD"), note: str("Note"), remove_extension: str("Extension id") }, ["job"]),
    preview: async (a): Promise<Preview> => {
      const job = await resolveJobId(a.job);
      const ch = (a.changes as Json) ?? {};
      const bad = Object.keys(ch).filter((k) => !["closed_on", "warranty_start_date", "warranty_months"].includes(k));
      if (bad.length) throw new Error(`Not a warranty field: ${bad.join(", ")}.`);
      if (a.extend_months != null && cleanMonths(a.extend_months) === null) throw new Error("The extension is a whole number of months.");
      const parts = [Object.keys(ch).length ? "change its dates" : "", a.extend_months ? `add ${a.extend_months} months` : "", s(a.remove_extension) ? "remove an extension" : ""].filter(Boolean);
      if (!parts.length) throw new Error("Nothing to change.");
      return { summary: `Warranty for ${job.label}: ${parts.join(", ")}.`, details: { now: (await loadJobWarranty(job.id)).coverage, ...a }, entity: "job", recordId: job.id };
    },
    execute: async (a, c) => {
      const job = await resolveJobId(a.job);
      const before = await loadJobWarranty(job.id);
      const ch = (a.changes as Json) ?? {};
      if (Object.keys(ch).length) await setJobWarranty(job.id, ch, actorOf(c));
      if (a.extend_months != null) await addExtension(job.id, { months: a.extend_months, purchased_on: a.purchased_on, note: a.note }, actorOf(c));
      if (s(a.remove_extension)) await removeExtension(job.id, s(a.remove_extension), actorOf(c));
      const after = await loadJobWarranty(job.id);
      return { result: after as unknown as Json, entity: "job", recordId: job.id, before: { coverage: before.coverage }, after: { coverage: after.coverage } };
    },
  },
  {
    name: "cmi_warranty_default",
    title: "Change the standard warranty length",
    description: "Super Admin: the number of months new warranties get. Only affects jobs closed afterward.",
    risk: "high",
    available: warrantyWrite,
    inputSchema: () => obj({ months: num("Months, 1 to 600") }, ["months"]),
    preview: async (a): Promise<Preview> => {
      if (cleanMonths(a.months) === null) throw new Error("Use a whole number of months, 1 to 600.");
      return { summary: `Set the standard warranty to ${a.months} months for jobs closed from now on.` };
    },
    execute: async (a, c) => ({ result: (await saveWarrantySettings(a.months, actorOf(c))) as unknown as Json }),
  },
];

// ─── Dashboard edits Claude was missing ──────────────────────────────────────

const TEAM_FIELDS = ["name", "role", "department", "bio", "tagline", "email", "phone", "profile_photo", "secondary_photo", "attributes", "availability", "sort_order", "status"] as const;
const pick = (src: unknown, keys: readonly string[]) => Object.fromEntries(Object.entries((src as Json) ?? {}).filter(([k]) => keys.includes(k)));
const INVOICE_ROLES = ["super_admin", "admin", "project_manager"];
const INVOICE_FIELDS = ["title", "status", "issue_date", "due_date", "amount", "amount_paid", "notes", "client_visible"] as const;

const missing: McpTool[] = [
  {
    name: "cmi_team_member_save",
    // Site Content people only (lib/site-content/access.ts).
    title: "Add or change a team profile",
    description: `Admins: add a person to the public Team page (no id, name required) or change one (id). Fields: ${TEAM_FIELDS.join(", ")}. To take someone off the page set status inactive; nothing is deleted.`,
    risk: "high",
    openWorld: true,
    available: (c) => isAdmin(c) && canManageSiteContent(c.ctx.email),
    inputSchema: () => obj({ id: str("Team member id (change)"), fields: anyObj("Fields to set") }, ["fields"]),
    preview: async (a): Promise<Preview> => {
      const f = pick(a.fields, TEAM_FIELDS);
      if (!Object.keys(f).length) throw new Error("Nothing to change.");
      if ("status" in f && !["active", "inactive"].includes(String(f.status))) throw new Error("status is active or inactive.");
      if (!s(a.id) && !s(f.name)) throw new Error("A new team member needs a name.");
      const who = s(a.id) ? String((await row("team_members", a.id, "team member")).name) : s(f.name);
      return { summary: `${s(a.id) ? "Change" : "Add"} ${who} on the public Team page.`, details: f, entity: "team_member", recordId: s(a.id) || undefined };
    },
    execute: async (a) => {
      const f = pick(a.fields, TEAM_FIELDS);
      const before = s(a.id) ? await row("team_members", a.id, "team member") : null;
      const after = s(a.id) ? await updateTeamMember(s(a.id), f as Partial<TeamMemberDraft>) : await createTeamMember({ status: "active", sort_order: 100, ...f } as unknown as TeamMemberDraft);
      return { result: { saved: after.name, id: after.id }, entity: "team_member", recordId: after.id, before, after };
    },
  },
  {
    name: "cmi_whats_new_update",
    title: "Change, publish or delete a What's New entry",
    description: "Admins: change fields (title, body, href, icon, tag, published true/false) or delete: true. Staff see published entries on the Overview, so this previews first.",
    risk: "high",
    available: async (c) => canManageWhatsNew(c.ctx.role) && (await isFeatureEnabled(DASHBOARD_FLAG)),
    inputSchema: () => obj({ id: str("Entry id"), changes: anyObj("Fields to change"), delete: { type: "boolean" } }, ["id"]),
    preview: async (a): Promise<Preview> => {
      const e = await row("whats_new", a.id, "What's New entry");
      if (a.delete !== true && !Object.keys((a.changes as Json) ?? {}).length) throw new Error("Nothing to change.");
      return { summary: `${a.delete === true ? "Permanently delete" : "Change"} the What's New entry "${e.title}".`, details: a.delete === true ? {} : (a.changes as Json), entity: "whats_new", recordId: s(a.id) };
    },
    execute: async (a) => {
      const before = await row("whats_new", a.id, "What's New entry");
      if (a.delete === true) { await deleteNews(s(a.id)); return { result: { deleted: true }, entity: "whats_new", recordId: s(a.id), before, after: null }; }
      const after = await updateNews(s(a.id), (a.changes as Json) ?? {});
      return { result: after as unknown as Json, entity: "whats_new", recordId: s(a.id), before, after };
    },
  },
  {
    name: "cmi_invoice_update",
    title: "Change an invoice",
    description: `Change an invoice's ${INVOICE_FIELDS.join(", ")}. It can be visible to the client, so it previews first. The number and job can't change.`,
    risk: "high",
    available: (c) => INVOICE_ROLES.includes(c.ctx.role) && c.ctx.isAdmin,
    inputSchema: () => obj({ id: str("Invoice id"), changes: anyObj("Fields to change") }, ["id", "changes"]),
    preview: async (a): Promise<Preview> => {
      const inv = await row("invoices", a.id, "invoice");
      const ch = pick(a.changes, INVOICE_FIELDS);
      if (!Object.keys(ch).length) throw new Error("Nothing to change.");
      return { summary: `Change invoice ${inv.invoice_number ?? ""}${inv.client_visible ? " (the client can see it)" : ""}.`, details: ch, entity: "invoice", recordId: s(a.id) };
    },
    execute: async (a) => {
      const before = await row("invoices", a.id, "invoice");
      const after = await updateInvoice(s(a.id), pick(a.changes, INVOICE_FIELDS) as never);
      return { result: after as unknown as Json, entity: "invoice", recordId: s(a.id), before, after };
    },
  },
  {
    name: "cmi_report_delete",
    title: "Delete a weekly report",
    description: "Permanently delete a weekly meeting report with its sections and items. Admins only. This can't be undone.",
    risk: "high",
    capGroup: "trash",
    available: async (c) => isAdmin(c) && canEditReports(c.ctx.role) && (await isFeatureEnabled(REPORTING_FLAG)),
    inputSchema: () => obj({ id: str("Report id") }, ["id"]),
    preview: async (a): Promise<Preview> => {
      const r = await row("meeting_reports", a.id, "report");
      return { summary: `Permanently delete the report "${r.title ?? r.id}" and everything in it. This can't be undone.`, entity: "report", recordId: s(a.id) };
    },
    execute: async (a) => {
      const before = await row("meeting_reports", a.id, "report");
      await deleteReport(s(a.id));
      return { result: { deleted: true }, entity: "report", recordId: s(a.id), before, after: null };
    },
  },
  {
    name: "cmi_projection_manage",
    title: "Add or remove a projection",
    description: "Admins: add an anticipated project to Projections (name, revenue, optional status, client_name, forecast_start, forecast_finish, notes, deal_id) or remove one (remove id; it is archived).",
    risk: "high",
    available: async (c) => canUseProjections(c.ctx.role) && (await isFeatureEnabled(PROJECTIONS_FLAG)),
    inputSchema: () => obj({ name: str("Name"), revenue: num("Anticipated value"), status: str("contracted, preconstruction, likely, proposal or on_hold"), client_name: str("Client"), forecast_start: str("YYYY-MM-DD"), forecast_finish: str("YYYY-MM-DD"), notes: str("Notes"), deal_id: str("Deal id"), remove: str("Projection id to remove") }),
    preview: async (a): Promise<Preview> => {
      if (s(a.remove)) { await row("projections", a.remove, "projection"); return { summary: "Remove this project from Projections (archived).", entity: "projection", recordId: s(a.remove) }; }
      if (!s(a.name) || typeof a.revenue !== "number") throw new Error("Give a name and the anticipated value.");
      return { summary: `Add "${s(a.name)}" to Projections at $${a.revenue.toLocaleString("en-US")}.`, details: a };
    },
    execute: async (a, c) => {
      if (s(a.remove)) { await archiveProjection(s(a.remove), actorOf(c)); return { result: { removed: true }, entity: "projection", recordId: s(a.remove) }; }
      const r = await createAnticipated({
        name: s(a.name), revenue: a.revenue as number, status: (s(a.status) || null) as never, client_name: s(a.client_name) || null,
        forecast_start: s(a.forecast_start) || null, forecast_finish: s(a.forecast_finish) || null, notes: s(a.notes) || null, deal_id: s(a.deal_id) || null,
      }, actorOf(c));
      return { result: r, entity: "projection", recordId: r.id, after: r };
    },
  },
  {
    name: "cmi_event_guest_remove",
    title: "Remove an event guest",
    description: "Remove one guest and their RSVP from an event invitation. Nothing is sent to them.",
    risk: "high",
    available: (c) => eventToolsAllowed(c.ctx),
    inputSchema: () => obj({ event_id: str("Event id"), rsvp_id: str("Guest (RSVP) id") }, ["event_id", "rsvp_id"]),
    preview: async (a): Promise<Preview> => {
      const g = await row("event_rsvps", a.rsvp_id, "guest");
      if (g.event_page_id !== s(a.event_id)) throw new Error("That guest isn't on this event.");
      return { summary: `Remove ${g.name ?? g.email ?? "this guest"} and their RSVP from the event. This can't be undone.`, entity: "event_rsvp", recordId: s(a.rsvp_id) };
    },
    execute: async (a) => {
      const before = await row("event_rsvps", a.rsvp_id, "guest");
      await removeGuest(s(a.event_id), s(a.rsvp_id));
      return { result: { removed: true }, entity: "event_rsvp", recordId: s(a.rsvp_id), before, after: null };
    },
  },
  {
    name: "cmi_job_type_create",
    title: "Add a job type or group",
    description: "Admins: add a choice to the Job Type or Job Group list.",
    risk: "write",
    available: isAdmin,
    inputSchema: () => obj({ kind: { type: "string", enum: ["type", "group"] }, name: str("Name") }, ["kind", "name"]),
    run: async (a) => {
      if (!s(a.name)) throw new Error("Give it a name.");
      const r = a.kind === "group" ? await createJobGroup({ name: s(a.name) }) : await createJobType({ name: s(a.name) });
      return { result: r as unknown as Json, entity: a.kind === "group" ? "job_group" : "job_type", recordId: r.id, after: r };
    },
  },
];

export function lifecycleTools(): McpTool[] {
  return [...lifecycle, ...missing];
}
