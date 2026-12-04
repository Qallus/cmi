// Lets Bolt use Claude's CMI tools (lib/mcp), with the same role checks, activity
// log and daily caps. High-risk tools only stage: the person taps Confirm on the
// card and the arguments stored on the server run, never ones from the browser.
//
// Only for people whose Claude access is on (Settings → Claude), so Bolt can't be
// a way around that switch. Google tools stay with Claude.
import type { McpCaller } from "@/lib/mcp/auth";
import type { PendingAction, StaffContext, ToolResult } from "./types";

// cmi_confirm / cmi_cancel: only the person confirms. The generic record tools: Bolt has its own.
const BLOCKED = new Set(["cmi_confirm", "cmi_cancel", "cmi_search_tools", "cmi_whoami", "cmi_create_record", "cmi_update_record", "cmi_list_records", "cmi_count_records", "cmi_list_entities", "cmi_describe_entity"]);
const allowedName = (name: string) => name.startsWith("cmi_") && !BLOCKED.has(name);

async function callerFor(ctx: StaffContext): Promise<McpCaller | null> {
  const { mcpAccessFor } = await import("@/lib/mcp/auth");
  if (!(await mcpAccessFor({ id: ctx.id, role_slug: ctx.role })).allowed) return null;
  return { ctx, companyWide: false, tokenId: null as unknown as string, clientId: "bolt", clientKind: "bolt", allowedTiers: ["read", "write", "high"] };
}

export const MCP_BRIDGE_DEFS = [
  {
    type: "function",
    function: {
      name: "find_cmi_tool",
      description: "Find a CMI action beyond the basic record tools: deals, schedules, inspections, field reports, trade partners, punch lists, warranties, jobs on hold, weekly reports, projections, landing pages, home page wording, blog, portfolio, team profiles, business cards, booking setup, events, files, Workspace, commitments, backups (status, start one, schedule). Returns tool names, what each does and its inputs. Then call use_cmi_tool.",
      parameters: { type: "object", properties: { keywords: { type: "string", description: "One or two words, e.g. 'warranty' or 'deal hold'" } }, required: ["keywords"] },
    },
  },
  {
    type: "function",
    function: {
      name: "use_cmi_tool",
      description: "Run one tool returned by find_cmi_tool, with its exact inputs. High-risk ones are staged for the person to confirm.",
      parameters: { type: "object", properties: { name: { type: "string" }, args: { type: "object", additionalProperties: true } }, required: ["name"] },
    },
  },
];

export async function bridgeAllowed(ctx: StaffContext): Promise<boolean> {
  return !!(await callerFor(ctx).catch(() => null));
}

export async function findCmiTools(keywords: string, ctx: StaffContext): Promise<ToolResult> {
  const caller = await callerFor(ctx);
  if (!caller) return { error: "CMI tools aren't switched on for this account (Settings → Claude)." };
  const { toolsFor } = await import("@/lib/mcp/tools");
  const words = keywords.toLowerCase().split(/\s+/).filter(Boolean);
  const all = (await toolsFor(caller)).filter((t) => allowedName(t.name));
  const hay = (t: (typeof all)[number]) => `${t.name} ${t.title} ${t.description}`.toLowerCase();
  let hits = all.filter((t) => words.every((w) => hay(t).includes(w)));
  if (!hits.length) hits = all.filter((t) => words.some((w) => hay(t).includes(w)));
  return { total: hits.length, tools: hits.slice(0, 12).map((t) => ({ name: t.name, risk: t.risk, description: t.description, inputs: t.inputSchema(caller) })) };
}

export async function useCmiTool(name: string, args: Record<string, unknown>, ctx: StaffContext): Promise<{ result: ToolResult; pending?: PendingAction }> {
  if (!allowedName(name)) return { result: { error: `"${name}" can't be used here.` } };
  const caller = await callerFor(ctx);
  if (!caller) return { result: { error: "CMI tools aren't switched on for this account (Settings → Claude)." } };
  const { runMcpTool } = await import("@/lib/mcp/server");
  const out = await runMcpTool(caller, name, args);
  if (out.isError) return { result: { error: out.text } };
  if (out.confirmation) {
    return {
      result: { status: "confirmation_required", summary: out.confirmation.summary, message: "Staged for staff confirmation. Tell the user to review and tap Confirm." },
      pending: { id: out.confirmation.id, kind: "mcp", summary: out.confirmation.summary, body: out.confirmation.details },
    };
  }
  return { result: { output: out.text } };
}

/** The person tapped Confirm: run the arguments stored when it was staged. */
export async function confirmCmiTool(id: string, ctx: StaffContext): Promise<ToolResult> {
  const caller = await callerFor(ctx);
  if (!caller) return { error: "CMI tools aren't switched on for this account (Settings → Claude)." };
  const { runMcpTool } = await import("@/lib/mcp/server");
  const out = await runMcpTool(caller, "cmi_confirm", { confirmation_id: id });
  return out.isError ? { error: out.text } : { message: "Done.", output: out.text };
}
