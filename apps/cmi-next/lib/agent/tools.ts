// OpenAI-compatible tool (function) definitions for Bolt + the dispatcher that
// executes them. Reads/creates/updates run inline; deletes and sends are staged
// as pending actions for the staff member to confirm.
import { publicProblem } from "./public-gate";
import { bridgeAllowed, confirmCmiTool, findCmiTools, MCP_BRIDGE_DEFS, useCmiTool as runCmiTool } from "./mcp-bridge";
import { ENTITIES, getEntity } from "./entities";
import { PUNCH_TOOL_DEF, executePunchPending, stagePunchList } from "@/lib/punch/bolt";
import { canWritePunch } from "@/lib/punch/types";
import { getJobOverview } from "./job-context";
import {
  countRecords, createRecord, deleteRecord, getRecord, listRecords, sendMessage, updateRecord,
} from "./registry";
import { DASHBOARD_GUIDE, searchGuide } from "./dashboard-guide";
import { SCHEDULE_HELP } from "@/lib/schedules/help";
import { COMPANY_LINES, findPeople, loadTeamDirectory } from "./team-directory";
import { loadHiddenNav } from "@/lib/nav-settings";
import { publicAppUrl } from "@/lib/twilio";
import type { PendingAction, StaffContext, ToolActivity, ToolResult } from "./types";
import { isFeatureEnabled } from "@/lib/flags";
import { canUseProjections, PROJECTIONS_FLAG } from "@/lib/projections/access";
import { loadBoard } from "@/lib/projections/data";
import { monthLabel } from "@/lib/projections/calc";
import { FIND_ARCHIVED_DEALS_DEF, RESTORE_DEAL_DEF, dealArchiveAllowed, findArchivedDeals, restoreDeal } from "./deal-archive";
import { EVENT_TOOL_DEFS, eventToolsAllowed, runEventTool } from "./event-tools";

const entityEnum = ENTITIES.map((e) => e.key);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const TOOL_DEFS: any[] = [
  {
    type: "function",
    function: {
      name: "count_records",
      description: "EXACT count of records, counted by the database. Use this for EVERY 'how many' / 'total' / 'number of' question, never list_records. Optional filters (exact field matches, case-insensitive for text, e.g. {\"type\":\"Lead\"}), search, and group_by to break the total down by one field (e.g. contacts by type, jobs by status).",
      parameters: {
        type: "object",
        properties: {
          entity: { type: "string", enum: entityEnum },
          filters: { type: "object", description: "Exact field matches, e.g. {\"type\":\"Lead\"}", additionalProperties: true },
          search: { type: "string", description: "Keyword to match common text fields" },
          group_by: { type: "string", description: "Field to break the count down by, e.g. \"type\" or \"status\"" },
        },
        required: ["entity"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "team_directory",
      description: "Who's who at CMI: owners and staff with their job title, email, phone, dashboard role, bio, specialties, hours, LinkedIn and public profile page. Use for ANY question about a person at CMI or the team ('who is…', 'Joe's phone', 'who are the owners', 'who's our superintendent'). Pass a name (nicknames and misspellings are fine) or leave it empty for everyone.",
      parameters: {
        type: "object",
        properties: { name: { type: "string", description: "A name, nickname or job title, e.g. 'Joe', 'Yovanna', 'superintendent'. Empty = the whole team." } },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "dashboard_help",
      description: "Look up where something is in the CMI dashboard and how to use it: the page, a link, how to get there from the sidebar or phone menu, what it does, and step-by-step directions. Use for any 'how do I', 'where is', 'can the dashboard…', or 'what does X do' question. Pass the user's words as the query.",
      parameters: {
        type: "object",
        properties: { query: { type: "string", description: "What the user wants to find or do, e.g. 'add a daily log' or 'hide a sidebar item'" } },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_entities",
      description: "List every dashboard entity Bolt can work with (key, label, purpose).",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "describe_entity",
      description: "Get the full field schema for one entity — every field, its type, allowed values, and which are required. Call this before creating or updating records you're unsure about.",
      parameters: {
        type: "object",
        properties: { entity: { type: "string", enum: entityEnum, description: "Entity key" } },
        required: ["entity"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_job_overview",
      description: "Load a full snapshot of ONE construction job in a single call: the job record plus its projects, tasks/milestones, change orders, invoices (with open balance), daily logs, selections, client updates, action items, internal notes, contacts, vendors, and assigned staff. Use this FIRST whenever the user asks about a specific job or says 'this job' — it's far more efficient than many list_records calls. Then use get_record/list_records to drill in, or create/update/delete to act on a child.",
      parameters: {
        type: "object",
        properties: { job: { type: "string", description: "Job id (uuid), job number (e.g. 25_014_Smith), or part of the job name/address" } },
        required: ["job"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_records",
      description: "List/search records of an entity (up to 50 per call). The result's `total` is the number of ALL matches; `returned` is just this page. For totals use count_records. Filters are exact matches (case-insensitive for text); search is a keyword lookup.",
      parameters: {
        type: "object",
        properties: {
          entity: { type: "string", enum: entityEnum },
          search: { type: "string", description: "Keyword to search common text fields" },
          filters: { type: "object", description: "Exact field matches, e.g. {\"status\":\"New\"}", additionalProperties: true },
          limit: { type: "number", description: "Max rows (default 20, max 50)" },
        },
        required: ["entity"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_record",
      description: "Fetch a single record by id.",
      parameters: {
        type: "object",
        properties: { entity: { type: "string", enum: entityEnum }, id: { type: "string" } },
        required: ["entity", "id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_record",
      description: "Create a new record. Provide field values in `data`. Call describe_entity first if unsure about fields.",
      parameters: {
        type: "object",
        properties: {
          entity: { type: "string", enum: entityEnum },
          data: { type: "object", description: "Field values keyed by field name", additionalProperties: true },
        },
        required: ["entity", "data"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_record",
      description: "Update fields on an existing record by id. Only include fields you want to change in `data`.",
      parameters: {
        type: "object",
        properties: {
          entity: { type: "string", enum: entityEnum },
          id: { type: "string" },
          data: { type: "object", additionalProperties: true },
        },
        required: ["entity", "id", "data"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_record",
      description: "Delete a record by id. This is destructive and will be staged for the staff member to confirm before it runs.",
      parameters: {
        type: "object",
        properties: { entity: { type: "string", enum: entityEnum }, id: { type: "string" } },
        required: ["entity", "id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "send_message",
      description: "Send an email or SMS to a person. This is outward-facing and will be staged for the staff member to confirm before sending.",
      parameters: {
        type: "object",
        properties: {
          channel: { type: "string", enum: ["email", "sms"] },
          to: { type: "string", description: "Recipient email address or phone number" },
          subject: { type: "string", description: "Email subject (email only)" },
          body: { type: "string", description: "Message body" },
          contact_id: { type: "string", description: "Optional linked contact id" },
        },
        required: ["channel", "to", "body"],
      },
    },
  },
];

// Projections (revenue forecast) is financial and Admin-only. It is NOT a
// generic entity (entity reads skip role checks); the tool is offered only to
// Admin / Super Admin with the flag on, and re-checks inside dispatch.
const PROJECTIONS_TOOL_DEF = {
  type: "function",
  function: {
    name: "get_projections_summary",
    description: "Read-only 12-month revenue forecast (Projections): monthly projected vs actual billing totals, remaining backlog (contracted vs potential), and the largest projects with their PM/Superintendent, remaining value and next months. Admin only. Use when asked about upcoming revenue, backlog, workload or the forecast.",
    parameters: { type: "object", properties: {}, required: [] },
  },
};

async function projectionsAllowed(ctx: StaffContext): Promise<boolean> {
  return canUseProjections(ctx.role) && (await isFeatureEnabled(PROJECTIONS_FLAG).catch(() => false));
}

// Tool list for this staff member (adds role-gated tools).
export async function toolDefsFor(ctx: StaffContext): Promise<any[]> {
  const defs = canWritePunch(ctx.role) ? [...TOOL_DEFS, PUNCH_TOOL_DEF] : [...TOOL_DEFS];
  if (dealArchiveAllowed(ctx)) defs.push(FIND_ARCHIVED_DEALS_DEF, RESTORE_DEAL_DEF);
  if (await eventToolsAllowed(ctx)) defs.push(...EVENT_TOOL_DEFS);
  if (await bridgeAllowed(ctx)) defs.push(...MCP_BRIDGE_DEFS);
  return (await projectionsAllowed(ctx)) ? [...defs, PROJECTIONS_TOOL_DEF] : defs;
}

async function projectionsSummary() {
  const board = await loadBoard();
  const rows = board.rows.filter((r) => r.include);
  return {
    window: `${monthLabel(board.window[0])} – ${monthLabel(board.window[board.window.length - 1])}`,
    billing_recorded: board.anyActuals,
    summary: board.summary,
    months: board.totals.map((t) => ({ month: monthLabel(t.month), projected: t.projected, actual: board.anyActuals ? t.actual : null, projects: t.projects })),
    beyond_window_by_year: board.beyondTotals,
    top_projects: [...rows].sort((a, b) => b.remaining - a.remaining).slice(0, 15).map((r) => ({
      name: r.name, job_number: r.job_number, status: r.status, anticipated: r.source !== "job",
      pm: r.pms.join(", ") || null, superintendent: r.supers.join(", ") || null,
      remaining: r.remaining, forecast_start: r.forecast_start, forecast_finish: r.forecast_finish,
      next_3_months: board.window.slice(0, 3).map((m) => ({ month: monthLabel(m), projected: r.months[m]?.projected ?? 0 })),
      warnings: r.warnings,
    })),
    total_projects: rows.length,
  };
}

function uid(): string {
  try { return crypto.randomUUID(); } catch { return `pa-${Date.now()}-${Math.round(Math.random() * 1e6)}`; }
}

export type DispatchOutcome = { result: ToolResult; pending?: PendingAction; activity: ToolActivity };

export async function dispatchTool(name: string, args: Record<string, unknown>, ctx: StaffContext): Promise<DispatchOutcome> {
  const act = (summary: string, ok = true): ToolActivity => ({ tool: name, summary, ok });

  try {
    switch (name) {
      case "list_entities":
        return { result: { entities: ENTITIES.map((e) => ({ key: e.key, label: e.label, description: e.description })) }, activity: act("Listed available data types") };

      case "describe_entity": {
        const e = getEntity(String(args.entity));
        if (!e) return { result: { error: `Unknown entity "${args.entity}".` }, activity: act(`Unknown entity ${args.entity}`, false) };
        return { result: { key: e.key, label: e.label, description: e.description, writeRoles: e.writeRoles, fields: e.fields }, activity: act(`Described ${e.label} fields`) };
      }

      case "get_projections_summary": {
        if (!(await projectionsAllowed(ctx))) return { result: { error: "Projections are available to Admins only." }, activity: act("Projections: not permitted", false) };
        return { result: await projectionsSummary(), activity: act("Loaded the revenue forecast (Projections)") };
      }

      case "list_events":
      case "get_event_rsvps":
      case "create_event_draft":
      case "record_event_rsvp": {
        const r = await runEventTool(name, args, ctx);
        const ok = !("error" in r);
        return { result: r, activity: act(ok ? `Events: ${name.replace(/_/g, " ")}` : String(r.error), ok) };
      }

      case "find_cmi_tool": {
        const r = await findCmiTools(String(args.keywords ?? ""), ctx);
        return { result: r, activity: act(r.error ? String(r.error) : `Looked for a CMI tool: ${String(args.keywords ?? "")}`, !r.error) };
      }

      case "use_cmi_tool": {
        const tool = String(args.name ?? "");
        const r = await runCmiTool(tool, (args.args as Record<string, unknown>) ?? {}, ctx);
        const label = tool.replace(/^cmi_/, "").replace(/_/g, " ");
        return { ...r, activity: act(r.result.error ? String(r.result.error) : r.pending ? `Staged: ${r.pending.summary}` : `Used ${label}`, !r.result.error) };
      }

      case "find_archived_deals": {
        if (!dealArchiveAllowed(ctx)) return { result: { error: `Your role (${ctx.role}) can't manage Pipeline deals.` }, activity: act("Archived deals: not permitted", false) };
        const r = await findArchivedDeals(args);
        return { result: r, activity: act(`Found ${r.total} archived deal(s)`) };
      }

      case "restore_deal": {
        if (!dealArchiveAllowed(ctx)) return { result: { error: `Your role (${ctx.role}) can't restore deals.` }, activity: act("Restore deal: not permitted", false) };
        const r = await restoreDeal(String(args.deal_id ?? ""), ctx);
        return { result: r, activity: act("error" in r ? String(r.error) : r.message, !("error" in r)) };
      }

      case "get_job_overview": {
        const r = await getJobOverview(String(args.job ?? ""));
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const label = (r as any)?.job?.job_number || (r as any)?.job?.job_name;
        return { result: r, activity: act(r.error ? String(r.error) : `Loaded job overview${label ? ` for ${label}` : ""}`, !r.error) };
      }

      case "count_records": {
        const r = await countRecords(String(args.entity), { search: args.search as string, filters: args.filters as Record<string, unknown>, group_by: args.group_by as string });
        return { result: r, activity: act(r.error ? `Count failed: ${r.error}` : `Counted ${String(args.entity)}: ${String((r as { total?: number }).total ?? 0)}`, !r.error) };
      }

      case "team_directory": {
        const everyone = await loadTeamDirectory();
        const query = String(args.name ?? "").trim();
        const people = query ? findPeople(everyone, query) : everyone;
        return {
          result: people.length
            ? { people, company_lines: COMPANY_LINES }
            : { people: [], company_lines: COMPANY_LINES, note: `No one at CMI matches "${query}". The team is: ${everyone.map((p) => p.name).join(", ")}.` },
          activity: act(query ? `Looked up ${query} in the team directory` : "Loaded the team directory"),
        };
      }

      case "dashboard_help": {
        const query = String(args.query ?? "");
        const matches = searchGuide(query);
        const hidden = new Set(await loadHiddenNav());
        const app = publicAppUrl();
        const entries = (matches.length ? matches : DASHBOARD_GUIDE.filter((e) => ["overview", "today"].includes(e.id))).map((e) => ({
          name: e.name,
          link: `${app}${e.path}`,
          how_to_get_there: hidden.has(e.path) ? `${e.nav} (currently hidden from the sidebar; use the link, or show it again in Settings → Sidebar Navigation)` : e.nav,
          who_can_use_it: e.roles ?? "All staff",
          what_it_does: e.summary,
          steps: e.steps ?? [],
        }));
        // Schedules questions also get the full how-it-works guide.
        const scheduleHelp = matches.some((e) => e.id === "schedules") ? Object.values(SCHEDULE_HELP) : undefined;
        return { result: { matches: entries, ...(scheduleHelp ? { schedule_guide: scheduleHelp } : {}), note: matches.length ? undefined : "No close match; showing the main pages." }, activity: act(`Looked up "${query}" in the dashboard guide`) };
      }

      case "list_records": {
        const r = await listRecords(String(args.entity), { search: args.search as string, filters: args.filters as Record<string, unknown>, limit: args.limit as number });
        return { result: r, activity: act(r.error ? `Search failed: ${r.error}` : `Found ${String((r as { total?: number }).total ?? 0)} ${String(args.entity)} record(s)`, !r.error) };
      }

      case "get_record": {
        const r = await getRecord(String(args.entity), String(args.id));
        return { result: r, activity: act(r.error ? r.error as string : `Read ${String(args.entity)} ${String(args.id)}`, !r.error) };
      }

      case "create_record": {
        const stop = publicProblem("create", String(args.entity), (args.data as Record<string, unknown>) || {});
        if (stop) return { result: { error: stop }, activity: act(stop, false) };
        const r = await createRecord(String(args.entity), (args.data as Record<string, unknown>) || {}, ctx);
        return { result: r, activity: act(r.error ? `Create failed: ${r.error}` : `Created ${String(args.entity)}`, !r.error) };
      }

      case "update_record": {
        const stop = publicProblem("update", String(args.entity), (args.data as Record<string, unknown>) || {});
        if (stop) return { result: { error: stop }, activity: act(stop, false) };
        const r = await updateRecord(String(args.entity), String(args.id), (args.data as Record<string, unknown>) || {}, ctx);
        return { result: r, activity: act(r.error ? `Update failed: ${r.error}` : `Updated ${String(args.entity)} ${String(args.id)}`, !r.error) };
      }

      case "delete_record": {
        const e = getEntity(String(args.entity));
        const summary = `Delete ${e?.label || args.entity} ${String(args.id)}`;
        const pending: PendingAction = { id: uid(), kind: "delete", summary, entity: String(args.entity), recordId: String(args.id) };
        return { result: { status: "confirmation_required", message: "Staged for staff confirmation. Tell the user to confirm to proceed.", summary }, pending, activity: act(`Staged: ${summary}`) };
      }

      case "send_message": {
        const channel = args.channel === "sms" ? "sms" : "email";
        const summary = `Send ${channel} to ${String(args.to)}`;
        const pending: PendingAction = {
          id: uid(), kind: "send", summary, channel,
          to: String(args.to), subject: args.subject ? String(args.subject) : undefined,
          body: String(args.body || ""), contactId: (args.contact_id as string) ?? null,
        };
        return { result: { status: "confirmation_required", message: "Staged for staff confirmation. Tell the user to confirm to send.", summary }, pending, activity: act(`Staged: ${summary}`) };
      }

      case "propose_punch_list": {
        const staged = await stagePunchList(args as Parameters<typeof stagePunchList>[0], ctx.role);
        if (!staged.ok) return { result: staged.result, activity: act(String(staged.result.error ?? staged.result.message ?? "Punch list needs more detail"), !staged.result.error) };
        const pending: PendingAction = { id: uid(), kind: "punch_list", summary: staged.summary, punch: staged.pending };
        return {
          result: { status: "confirmation_required", message: "Staged for staff confirmation. Tell the user to review the items and tap Save to add them.", summary: staged.summary },
          pending, activity: act(`Staged: ${staged.summary}`),
        };
      }

      default:
        return { result: { error: `Unknown tool "${name}".` }, activity: act(`Unknown tool ${name}`, false) };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Tool error.";
    return { result: { error: msg }, activity: act(`Error: ${msg}`, false) };
  }
}

// Executes a confirmed pending action (delete or send). Used by /api/agent/execute.
export async function executePending(action: PendingAction, ctx: StaffContext): Promise<ToolResult> {
  if (action.kind === "delete" && action.entity && action.recordId) {
    return deleteRecord(action.entity, action.recordId, ctx);
  }
  if (action.kind === "mcp") return confirmCmiTool(String(action.id), ctx);
  if (action.kind === "punch_list" && action.punch) {
    return executePunchPending(action.punch, ctx);
  }
  if (action.kind === "send" && action.channel && action.to) {
    return sendMessage({ channel: action.channel, to: action.to, subject: action.subject, body: action.body || "", contactId: action.contactId ?? null }, ctx);
  }
  return { error: "Invalid action." };
}
