// Bolt's plain record edits never put something in front of clients or the
// public. Publishing goes through a tool that shows a Confirm card. Pure, tested.

/** Public or client-facing records, and the value that keeps a new one private. */
const PRIVATE_VALUE: Record<string, { field: string; value: string; byDefault: boolean }> = {
  blog_post: { field: "status", value: "draft", byDefault: true },
  business_card: { field: "status", value: "draft", byDefault: true },
  portfolio_item: { field: "status", value: "draft", byDefault: false },
  team_member: { field: "status", value: "inactive", byDefault: false },
  job_update: { field: "visibility", value: "internal", byDefault: false },
};

const HOW = "Use find_cmi_tool to get the tool for it, which asks for a Confirm first, or do it in the dashboard.";

/** Why Bolt can't save this as it is, or null. */
export function publicProblem(mode: "create" | "update", entity: string, data: Record<string, unknown>): string | null {
  const yes = (v: unknown) => v === true || v === "true";
  const rule = PRIVATE_VALUE[entity];
  if (rule) {
    // An edit could change something already live.
    if (mode === "update") return `Clients or the public may see this. ${HOW}`;
    const v = data[rule.field];
    const isPrivate = v === undefined || v === null || v === "" ? rule.byDefault : String(v).toLowerCase() === rule.value;
    if (!isPrivate) return `That would show it to clients or the public. Create it with ${rule.field} "${rule.value}", or: ${HOW}`;
  }
  if (yes(data.is_public) || yes(data.published) || yes(data.client_visible) || yes(data.visible_to_client) || (!rule && /client|public|shared/i.test(String(data.visibility ?? "")))) {
    return `That would show it to clients or the public. ${HOW}`;
  }
  return null;
}
