// Yellow Bus data (service role). Lists never include secrets; a secret leaves
// the server only through revealSecret, which logs first and refuses if it can't.
import { randomUUID } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { decryptSecret, encryptSecret, parseKey } from "./crypto";
import { canRemoveMember, cleanFields, isSamePerson, secretChange, type YellowBusEvent, type YellowBusItem, type YellowBusMember } from "./rules";

export class YellowBusError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

export type Actor = { id: string; name: string; ip: string | null };
type SecretField = "password" | "notes";
const COLUMN = { password: "password_enc", notes: "secure_notes_enc" } as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const COLS = "id, name, category, tagline, description, login_url, ip_address, username, password_enc, two_factor, mcp_url, mcp_note, secure_notes_enc, owner_note, renews_on, sort_order, archived_at, updated_at";

export const keyReady = () => parseKey(process.env.YELLOW_BUS_KEY) !== null;
function requireKey(): Buffer {
  const key = parseKey(process.env.YELLOW_BUS_KEY);
  if (!key) throw new YellowBusError("Passwords can't be saved or shown until YELLOW_BUS_KEY is set in Coolify.", 503);
  return key;
}
const contextOf = (id: string, f: SecretField) => `yellow-bus:${id.toLowerCase()}:${f}`;
function checkId(id: string) { if (!UUID.test(id)) throw new YellowBusError("Not found.", 404); }
function valid<T>(fn: () => T): T {
  try { return fn(); } catch (e) { throw e instanceof YellowBusError ? e : new YellowBusError((e as Error).message); }
}
/** Database errors can quote row contents, so they never reach the browser. */
function fail(error: unknown): never {
  console.error("[yellow-bus]", (error as { code?: string })?.code ?? "error");
  throw new YellowBusError("Something went wrong.", 500);
}

/** A row without its ciphertext. */
function toItem(row: Record<string, unknown>): YellowBusItem {
  const { password_enc, secure_notes_enc, ...rest } = row;
  return { ...rest, has_password: !!password_enc, has_notes: !!secure_notes_enc } as YellowBusItem;
}

async function log(actor: Actor, action: string, item?: { id: string; name: string } | null): Promise<void> {
  const { error } = await getSupabaseAdmin().from("yellow_bus_audit").insert({
    item_id: item?.id ?? null, item_name: item?.name ?? null, staff_user_id: actor.id, staff_name: actor.name, action, ip: actor.ip,
  });
  if (error) fail(error);
}

/** On the list, and signed in with the address they were added under. */
export async function isMember(staffId: string, signInEmail: string): Promise<boolean> {
  const { data } = await getSupabaseAdmin().from("yellow_bus_members").select("email").eq("staff_user_id", staffId).maybeSingle();
  return isSamePerson(data?.email as string | undefined, signInEmail);
}

export async function listItems(): Promise<YellowBusItem[]> {
  const { data, error } = await getSupabaseAdmin().from("yellow_bus_items").select(COLS).order("sort_order").order("name");
  if (error) fail(error);
  return (data ?? []).map((r) => toItem(r as Record<string, unknown>));
}

function secretColumns(input: Record<string, unknown>, id: string): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const [field, name, max] of [["password", "password", 500], ["notes", "secure_notes", 5000]] as const) {
    const c = valid(() => secretChange(input, name, max));
    if (c.kind === "clear") out[COLUMN[field]] = null;
    else if (c.kind === "set") out[COLUMN[field]] = encryptSecret(c.value, requireKey(), contextOf(id, field));
  }
  return out;
}

export async function createItem(input: Record<string, unknown>, actor: Actor): Promise<YellowBusItem> {
  const id = randomUUID();
  const fields = valid(() => cleanFields(input, false));
  const row = { id, ...fields, ...secretColumns(input, id), sort_order: 1000, created_by: actor.id, updated_by: actor.id };
  const { data, error } = await getSupabaseAdmin().from("yellow_bus_items").insert(row).select(COLS).single();
  if (error) fail(error);
  const item = toItem(data as Record<string, unknown>);
  await log(actor, "create", item);
  return item;
}

export async function updateItem(id: string, input: Record<string, unknown>, actor: Actor): Promise<YellowBusItem> {
  checkId(id);
  const patch: Record<string, unknown> = { ...valid(() => cleanFields(input, true)), ...secretColumns(input, id) };
  let action = "update";
  if (typeof input.archived === "boolean") {
    patch.archived_at = input.archived ? new Date().toISOString() : null;
    action = input.archived ? "archive" : "restore";
  } else if ("password_enc" in patch) {
    action = patch.password_enc ? "change_password" : "clear_password";
  }
  const { data, error } = await getSupabaseAdmin().from("yellow_bus_items")
    .update({ ...patch, updated_by: actor.id, updated_at: new Date().toISOString() }).eq("id", id).select(COLS).maybeSingle();
  if (error) fail(error);
  if (!data) throw new YellowBusError("Not found.", 404);
  const item = toItem(data as Record<string, unknown>);
  await log(actor, action, item);
  return item;
}

export async function deleteItem(id: string, actor: Actor): Promise<void> {
  checkId(id);
  const { data, error } = await getSupabaseAdmin().from("yellow_bus_items").delete().eq("id", id).select("id, name").maybeSingle();
  if (error) fail(error);
  if (!data) throw new YellowBusError("Not found.", 404);
  await log(actor, "delete", data as { id: string; name: string });
}

export async function revealSecret(id: string, field: SecretField, copy: boolean, actor: Actor): Promise<string> {
  checkId(id);
  const key = requireKey();
  const { data, error } = await getSupabaseAdmin().from("yellow_bus_items").select("id, name, password_enc, secure_notes_enc").eq("id", id).maybeSingle();
  if (error) fail(error);
  const stored = data?.[COLUMN[field]] as string | null | undefined;
  if (!data || !stored) throw new YellowBusError("Nothing saved here.", 404);
  let value: string;
  try { value = decryptSecret(stored, key, contextOf(id, field)); }
  catch { throw new YellowBusError("This can't be unlocked with the current YELLOW_BUS_KEY.", 409); }
  // Logged before it's handed over: no log, no secret.
  await log(actor, `${copy ? "copy" : "view"}_${field}`, { id: data.id as string, name: data.name as string });
  return value;
}

// ── People ─────────────────────────────────────────────────────────────────

async function superAdmins(): Promise<YellowBusMember[]> {
  const { data, error } = await getSupabaseAdmin().from("staff_users").select("id, display_name, email")
    .eq("role_slug", "super_admin").eq("status", "active").order("display_name");
  if (error) fail(error);
  return (data ?? []).map((s) => ({ id: s.id as string, name: (s.display_name as string | null) || (s.email as string), email: s.email as string }));
}

/** Who's in, and the active Super Admins who could be added. */
export async function listMembers(): Promise<{ members: YellowBusMember[]; candidates: YellowBusMember[] }> {
  const [{ data, error }, people] = await Promise.all([getSupabaseAdmin().from("yellow_bus_members").select("staff_user_id"), superAdmins()]);
  if (error) fail(error);
  const ids = new Set((data ?? []).map((m) => m.staff_user_id as string));
  return { members: people.filter((p) => ids.has(p.id)), candidates: people.filter((p) => !ids.has(p.id)) };
}

export async function addMember(id: string, actor: Actor): Promise<void> {
  const person = (await superAdmins()).find((p) => p.id === id);
  if (!person) throw new YellowBusError("Only an active Super Admin can be added.");
  const { error } = await getSupabaseAdmin().from("yellow_bus_members").upsert({ staff_user_id: id, email: person.email.trim().toLowerCase(), added_by: actor.id }, { onConflict: "staff_user_id" });
  if (error) fail(error);
  await log(actor, "member_add", { id, name: person.name });
}

export async function removeMember(id: string, actor: Actor): Promise<void> {
  const { members } = await listMembers();
  if (!canRemoveMember(members.map((m) => m.id), id)) throw new YellowBusError("Yellow Bus needs at least one person.");
  const { error } = await getSupabaseAdmin().from("yellow_bus_members").delete().eq("staff_user_id", id);
  if (error) fail(error);
  await log(actor, "member_remove", { id, name: members.find((m) => m.id === id)!.name });
}

export async function listAudit(): Promise<YellowBusEvent[]> {
  const { data, error } = await getSupabaseAdmin().from("yellow_bus_audit").select("id, item_name, staff_name, action, at").order("at", { ascending: false }).limit(200);
  if (error) fail(error);
  return (data ?? []) as YellowBusEvent[];
}
