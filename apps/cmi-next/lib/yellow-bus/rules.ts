// Yellow Bus rules with no I/O: cleaning input and who can be removed. Tested.

export const CATEGORIES = [
  "Hosting and code", "Data and files", "Messaging", "Google", "Design", "AI and automation", "Finance", "Other",
] as const;

export type YellowBusItem = {
  id: string; name: string; category: string; tagline: string | null; description: string | null; login_url: string | null; ip_address: string | null;
  username: string | null; two_factor: string | null; mcp_url: string | null; mcp_note: string | null; owner_note: string | null;
  renews_on: string | null; sort_order: number; archived_at: string | null; updated_at: string; has_password: boolean; has_notes: boolean;
};
export type YellowBusMember = { id: string; name: string; email: string };
export type YellowBusEvent = { id: number; item_name: string | null; staff_name: string | null; action: string; at: string };

const LIMITS: Record<string, number> = {
  name: 120, category: 60, tagline: 120, description: 2000, login_url: 500, username: 200,
  two_factor: 200, mcp_url: 500, mcp_note: 1000, owner_note: 500, renews_on: 10, ip_address: 60,
};

/** An IPv4 or IPv6 address, with a port if there is one: 100.64.0.1, 100.64.0.1:8080, [fd7a::1]:22. */
export function isIpAddress(v: string): boolean {
  const port = (p: string | undefined) => p === undefined || (/^\d{1,5}$/.test(p) && Number(p) >= 1 && Number(p) <= 65535);
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::(\d+))?$/.exec(v);
  if (v4) return v4.slice(1, 5).every((n) => Number(n) <= 255 && String(Number(n)) === n) && port(v4[5]);
  const v6 = /^\[([0-9a-f:.]+)\](?::(\d+))?$/i.exec(v) ?? /^([0-9a-f:.]*:[0-9a-f:.]*:[0-9a-f:.]*)$/i.exec(v);
  if (!v6 || !port(v6[2])) return false;
  try { return new URL(`http://[${v6[1]}]/`).hostname.startsWith("["); } catch { return false; }
}

/** Text columns from input. With `partial`, only the fields that were sent. */
export function cleanFields(input: Record<string, unknown>, partial: boolean): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const [field, max] of Object.entries(LIMITS)) {
    if (!Object.prototype.hasOwnProperty.call(input, field)) continue;
    const raw = input[field];
    if (raw !== null && typeof raw !== "string") throw new Error(`"${field}" isn't valid.`);
    const v = (raw ?? "").trim();
    if (v.length > max) throw new Error(`"${field}" is too long (${max} characters max).`);
    if ((field === "login_url" || field === "mcp_url") && v) {
      let ok = false;
      try { ok = v.startsWith("https://") && new URL(v).protocol === "https:"; } catch { /* not a URL */ }
      if (!ok) throw new Error("Links must be full https:// addresses.");
    }
    if (field === "ip_address" && v && !isIpAddress(v)) throw new Error("The IP address isn't valid. Use one like 192.168.1.10, with :port if it needs one.");
    if (field === "renews_on" && v) {
      const d = new Date(`${v}T00:00:00Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw new Error("The renewal date isn't a real date.");
    }
    out[field] = v || null;
  }
  if ((!partial || "name" in out) && !out.name) throw new Error("The tool needs a name.");
  if ("category" in out && !out.category) out.category = "Other";
  return out;
}

/** A write-only secret: left out keeps it, "" clears it, anything else sets it. */
export function secretChange(input: Record<string, unknown>, field: string, max: number): { kind: "keep" | "clear" } | { kind: "set"; value: string } {
  const v = Object.prototype.hasOwnProperty.call(input, field) ? input[field] : undefined;
  if (v === undefined || v === null) return { kind: "keep" };
  if (typeof v !== "string") throw new Error(`"${field}" isn't valid.`);
  if (v.length > max) throw new Error(`"${field}" is too long (${max} characters max).`);
  return v === "" ? { kind: "clear" } : { kind: "set", value: v };
}

/** The address recorded for a member is the one signed in now. */
export function isSamePerson(recorded: string | null | undefined, signedIn: string | null | undefined): boolean {
  const a = (recorded ?? "").trim().toLowerCase();
  return a !== "" && a === (signedIn ?? "").trim().toLowerCase();
}

/** Yellow Bus always keeps at least one person. */
export function canRemoveMember(memberIds: string[], id: string): boolean {
  return memberIds.includes(id) && memberIds.length > 1;
}
