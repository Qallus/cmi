// More dashboard edits for Claude (and Bolt through it): business cards, booking
// setup and event pages, image uploads, Workspace delete/restore, portfolio order.
// Anything the public can see previews first.
import { canManageSiteContent } from "@/lib/site-content/access";
import { randomUUID } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { deleteLead, getLeadOwner, saveCard, setCardStatus } from "@/lib/business-cards/data";
import type { SaveCardPayload } from "@/lib/business-cards/types";
import { createBookingEventPage, deleteBookingEventPage, updateBookingEventPage } from "@/lib/booking/data";
import { getDocument, deleteDocument, listArchivedDocuments, listDocumentVersions, restoreDocument, restoreDocumentVersion } from "@/lib/workspace/repository";
import { reorderPortfolio } from "@/lib/portfolio/data";
import { imageType, MAX_IMAGE_BYTES } from "./image-check";
import type { McpCaller } from "./auth";
import type { Preview } from "./actions";
import type { McpTool } from "./tools";

type Json = Record<string, unknown>;
const obj = (properties: Json = {}, required: string[] = []) => ({ type: "object", properties, required });
const str = (description: string) => ({ type: "string", description });
const bool = (description: string) => ({ type: "boolean", description });
const anyObj = (description: string) => ({ type: "object", additionalProperties: true, description });
const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const sb = () => getSupabaseAdmin();
const isAdmin = (c: McpCaller) => ["super_admin", "admin"].includes(c.ctx.role);
const superAdmin = (c: McpCaller) => c.ctx.role === "super_admin";
const pick = (src: unknown, keys: readonly string[]) => Object.fromEntries(Object.entries((src as Json) ?? {}).filter(([k]) => keys.includes(k)));

async function row(table: string, id: unknown, label: string): Promise<Json> {
  const { data } = await sb().from(table).select("*").eq("id", s(id)).maybeSingle();
  if (!data) throw new Error(`No ${label} with that id.`);
  return data as Json;
}

// ─── Business cards ──────────────────────────────────────────────────────────

const CARD_FIELDS = ["card_name", "display_name", "first_name", "last_name", "job_title", "company_name", "department", "bio", "profile_photo_url", "logo_url",
  "background_image_url", "background_color", "accent_color", "text_color", "card_mode", "theme_mode", "layout_template", "primary_phone", "sms_phone",
  "primary_email", "website_url", "maps_url", "intro_video_url", "slug", "links", "sections"] as const;

/** A card its owner or an admin may change. */
async function myCard(id: unknown, c: McpCaller): Promise<Json> {
  const card = await row("business_cards", id, "business card");
  if (!isAdmin(c) && card.staff_user_id !== c.ctx.id) throw new Error("You can only change your own card.");
  return card;
}
async function myLead(id: unknown, c: McpCaller): Promise<void> {
  const lead = await getLeadOwner(s(id));
  if (!lead) throw new Error("No lead with that id.");
  if (!isAdmin(c) && lead.owner_staff_id !== c.ctx.id) throw new Error("You can only manage leads for your own cards.");
}

const cardTools: McpTool[] = [
  {
    name: "cmi_business_card_save",
    title: "Add, change or publish a business card",
    description: `Create a digital business card (no id, display_name required) or change one (id; your own, or any for Admins). fields: ${CARD_FIELDS.join(", ")}. Sending links or sections replaces all of them. status: draft, published or archived.`,
    risk: "high",
    openWorld: true,
    inputSchema: () => obj({ id: str("Card id (change)"), fields: anyObj("Fields to set"), status: { type: "string", enum: ["draft", "published", "archived"] } }),
    preview: async (a, c): Promise<Preview> => {
      const f = pick(a.fields, CARD_FIELDS);
      const card = s(a.id) ? await myCard(a.id, c) : null;
      if (!card && !s(f.display_name)) throw new Error("A new card needs a display_name.");
      if (!Object.keys(f).length && !s(a.status)) throw new Error("Nothing to change.");
      return { summary: `${card ? "Change" : "Create"} the business card "${card?.display_name ?? s(f.display_name)}"${s(a.status) ? ` and set it to ${s(a.status)}` : ""}.`, details: f, entity: "business_card", recordId: s(a.id) || undefined };
    },
    execute: async (a, c) => {
      const f = pick(a.fields, CARD_FIELDS);
      const before = s(a.id) ? await myCard(a.id, c) : null;
      let id = s(a.id);
      if (!id || Object.keys(f).length) {
        // Keep the card's own slug unless a new one was given.
        const payload = { ...f, ...(id ? { id, slug: f.slug ?? before?.slug } : { status: "draft" }) } as SaveCardPayload;
        id = (await saveCard(payload, { ownerStaffId: c.ctx.id, isAdmin: isAdmin(c) })).id;
      }
      if (s(a.status)) await setCardStatus(id, s(a.status) as never);
      return { result: { saved: true, id }, entity: "business_card", recordId: id, before, after: await row("business_cards", id, "business card") };
    },
  },
  {
    name: "cmi_business_card_lead_delete",
    title: "Delete a business card lead",
    description: "Permanently delete a lead captured by a business card (your own, or any for Admins).",
    risk: "high",
    capGroup: "trash",
    inputSchema: () => obj({ lead_id: str("Lead id") }, ["lead_id"]),
    preview: async (a, c): Promise<Preview> => {
      await myLead(a.lead_id, c);
      return { summary: "Permanently delete this business card lead. This can't be undone.", entity: "business_card_lead", recordId: s(a.lead_id) };
    },
    execute: async (a, c) => {
      await myLead(a.lead_id, c);
      const before = await row("business_card_leads", a.lead_id, "lead");
      await deleteLead(s(a.lead_id));
      return { result: { deleted: true }, entity: "business_card_lead", recordId: s(a.lead_id), before, after: null };
    },
  },
];

// ─── Booking ─────────────────────────────────────────────────────────────────

const SETUP = {
  appointment_type: { table: "booking_appointment_types", label: "appointment type", fields: ["name", "slug", "description", "duration_minutes", "buffer_before_minutes", "buffer_after_minutes", "min_notice_minutes", "max_days_in_advance", "location_type", "meeting_url", "color", "client_visible", "display_order", "is_active"], required: ["name", "slug", "duration_minutes"], canDelete: false },
  hours: { table: "booking_availability_rules", label: "hours rule", fields: ["staff_user_id", "appointment_type_id", "day_of_week", "start_time", "end_time", "timezone", "is_available"], required: ["day_of_week", "start_time", "end_time"], canDelete: true },
  blocked_time: { table: "booking_blocked_times", label: "blocked time", fields: ["staff_user_id", "title", "start_time", "end_time", "timezone", "reason", "blocks_public_booking"], required: ["start_time", "end_time"], canDelete: true },
  question: { table: "booking_question_fields", label: "booking question", fields: ["appointment_type_id", "field_key", "label", "field_type", "options", "required", "display_order", "is_active"], required: ["appointment_type_id", "field_key", "label", "field_type"], canDelete: false },
} as const;
type SetupKind = keyof typeof SETUP;
const setupOf = (v: unknown) => {
  const k = SETUP[s(v) as SetupKind];
  if (!k) throw new Error(`kind is one of: ${Object.keys(SETUP).join(", ")}.`);
  return k;
};

const EVENT_FIELDS = ["title", "slug", "summary", "description", "appointment_type_id", "host_staff_user_id", "project_id", "start_time", "end_time", "location_type", "location", "meeting_url",
  "capacity", "requires_approval", "client_visible", "show_on_project_manager", "status", "event_type", "photo_url", "video_url", "gallery_urls", "show_spots_remaining"] as const;
/** Registration event pages only; invitations have their own tools. */
async function eventPage(id: unknown): Promise<Json> {
  const e = await row("booking_event_pages", id, "event page");
  if (e.kind === "invitation") throw new Error("That's an event invitation: use the cmi_event tools.");
  return e;
}

const bookingTools: McpTool[] = [
  {
    name: "cmi_booking_setup",
    title: "Booking setup",
    description: "Read the booking setup: appointment types, weekly hours, blocked times, booking questions and registration event pages.",
    risk: "read",
    available: isAdmin,
    inputSchema: () => obj(),
    run: async () => {
      const read = async (t: string) => (await sb().from(t).select("*").limit(300)).data ?? [];
      const [types, hours, blocked, questions, events] = await Promise.all([...Object.values(SETUP).map((k) => read(k.table)), read("booking_event_pages")]);
      return { result: { appointment_types: types, hours, blocked_times: blocked, questions, event_pages: (events as Json[]).filter((e) => e.kind !== "invitation") } };
    },
  },
  {
    name: "cmi_booking_setup_save",
    title: "Change booking setup",
    description: "Admins: add (no id) or change (id) an appointment_type, hours (day_of_week 0 = Sunday, start_time, end_time), blocked_time or question; delete: true removes hours or a blocked time. Turn a type or question off with is_active false. It changes what the public can book.",
    risk: "high",
    openWorld: true,
    available: isAdmin,
    inputSchema: () => obj({ kind: { type: "string", enum: Object.keys(SETUP) }, id: str("Id (change or delete)"), fields: anyObj("Fields to set"), delete: bool("Remove it") }, ["kind"]),
    preview: async (a): Promise<Preview> => {
      const k = setupOf(a.kind), f = pick(a.fields, k.fields);
      if (s(a.id)) await row(k.table, a.id, k.label);
      if (a.delete === true) {
        if (!k.canDelete || !s(a.id)) throw new Error(k.canDelete ? "Which one? Give its id." : "That can't be deleted; set is_active false instead.");
        return { summary: `Remove this ${k.label} from the booking page setup.`, recordId: s(a.id) };
      }
      const missing = s(a.id) ? [] : k.required.filter((r) => f[r] === undefined || f[r] === "");
      if (missing.length) throw new Error(`Missing: ${missing.join(", ")}.`);
      if (!Object.keys(f).length) throw new Error("Nothing to change.");
      return { summary: `${s(a.id) ? "Change" : "Add"} a ${k.label}. This changes what people can book.`, details: f, recordId: s(a.id) || undefined };
    },
    execute: async (a) => {
      const k = setupOf(a.kind), f = pick(a.fields, k.fields), id = s(a.id);
      const before = id ? await row(k.table, id, k.label) : null;
      if (a.delete === true) {
        if (!k.canDelete || !id) throw new Error("That can't be deleted.");
        const { error } = await sb().from(k.table).delete().eq("id", id);
        if (error) throw new Error(error.message);
        return { result: { deleted: true }, entity: s(a.kind), recordId: id, before, after: null };
      }
      const { data, error } = id ? await sb().from(k.table).update(f).eq("id", id).select().single() : await sb().from(k.table).insert(f).select().single();
      if (error) throw new Error(error.message);
      return { result: data as Json, entity: s(a.kind), recordId: (data as { id: string }).id, before, after: data };
    },
  },
  {
    name: "cmi_event_page_save",
    title: "Add, change or delete a registration event page",
    description: `Admins: a registration event page (not invitations). New: title, start_time and end_time (ISO) in fields. fields: ${EVENT_FIELDS.join(", ")} (status draft, published, private). delete: true removes it, only while nobody has registered.`,
    risk: "high",
    openWorld: true,
    available: isAdmin,
    inputSchema: () => obj({ id: str("Event page id"), fields: anyObj("Fields to set"), delete: bool("Delete it") }),
    preview: async (a): Promise<Preview> => {
      const f = pick(a.fields, EVENT_FIELDS);
      const e = s(a.id) ? await eventPage(a.id) : null;
      if (a.delete === true) {
        if (!e) throw new Error("Which event? Give its id.");
        if (Number(e.registration_count) > 0) throw new Error("People have registered, so it can't be deleted here. Set status private to hide it.");
        return { summary: `Permanently delete the event page "${e.title}".`, entity: "event_page", recordId: s(a.id) };
      }
      if (!e && (!s(f.title) || !s(f.start_time) || !s(f.end_time))) throw new Error("A new event needs a title, start_time and end_time.");
      if (!Object.keys(f).length) throw new Error("Nothing to change.");
      return { summary: `${e ? "Change" : "Add"} the event page "${e?.title ?? f.title}".${f.status === "published" ? " Publishing can notify push subscribers." : ""}`, details: f, entity: "event_page", recordId: s(a.id) || undefined };
    },
    execute: async (a) => {
      const f = pick(a.fields, EVENT_FIELDS), id = s(a.id);
      const before = id ? await eventPage(id) : null;
      if (a.delete === true) {
        if (!id || Number(before?.registration_count) > 0) throw new Error("People have registered, so it can't be deleted here.");
        await deleteBookingEventPage(id);
        return { result: { deleted: true }, entity: "event_page", recordId: id, before, after: null };
      }
      const saved = (id ? await updateBookingEventPage(id, f as never) : await createBookingEventPage(f as never)) as Json;
      return { result: saved, entity: "event_page", recordId: id || String(saved?.id ?? ""), before, after: saved };
    },
  },
];

// ─── Images, Workspace, portfolio order ──────────────────────────────────────

const contentTools: McpTool[] = [
  {
    name: "cmi_image_upload",
    title: "Upload an image",
    description: "Upload a PNG, JPEG, WebP or GIF (base64, up to 5 MB) and get a link to use in a page, post, portfolio item or profile. The link is public to anyone who has it, so never upload private documents.",
    risk: "write",
    openWorld: true,
    inputSchema: () => obj({ filename: str("e.g. kitchen.jpg"), base64: str("The image, base64") }, ["filename", "base64"]),
    run: async (a, c) => {
      const raw = s(a.base64).replace(/^data:[^,]*,/, "");
      if (raw.length > MAX_IMAGE_BYTES * 1.4) throw new Error("Images can be up to 5 MB.");
      const bytes = Buffer.from(raw, "base64");
      if (bytes.length > MAX_IMAGE_BYTES) throw new Error("Images can be up to 5 MB.");
      const type = imageType(bytes);
      if (!type) throw new Error("That isn't a PNG, JPEG, WebP or GIF image.");
      const base = s(a.filename).toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/[^a-z0-9-]+/g, "-").slice(0, 60) || "image";
      const path = `ai-uploads/${randomUUID()}-${base}.${type.ext}`;
      const { error } = await sb().storage.from("cmi-media").upload(path, bytes, { contentType: type.mime, cacheControl: "3600", upsert: false });
      if (error) throw new Error(error.message);
      const url = sb().storage.from("cmi-media").getPublicUrl(path).data.publicUrl;
      return { result: { url, type: type.mime, size: bytes.length }, entity: "image", recordId: path, after: { url, by: c.ctx.id } };
    },
  },
  {
    name: "cmi_workspace_manage",
    title: "Delete or restore a Workspace document",
    description: "Super Admin. action list_removed: archived and deleted documents you can restore. delete: move one to the trash. restore: bring one back. versions: its saved versions. restore_version: go back to one (version_id; the current text is saved first).",
    risk: "write",
    available: superAdmin,
    inputSchema: () => obj({ action: { type: "string", enum: ["list_removed", "delete", "restore", "versions", "restore_version"] }, id: str("Document id"), version_id: str("Version id") }, ["action"]),
    run: async (a, c) => {
      const id = s(a.id);
      if (a.action === "list_removed") return { result: { documents: await listArchivedDocuments(c.ctx.id) } };
      if (a.action === "restore") {
        // Only what this person could see in the trash.
        if (!(await listArchivedDocuments(c.ctx.id)).some((d) => d.id === id)) throw new Error("No removed document with that id that you can open.");
        await restoreDocument(id, c.ctx.id);
        return { result: { restored: true }, entity: "workspace_document", recordId: id };
      }
      const doc = (await getDocument(id, c.ctx.id)) as unknown as Json | null;
      if (!doc) throw new Error("No document with that id (or you can't open it).");
      if (a.action === "versions") return { result: { versions: await listDocumentVersions(id) } };
      if (a.action === "restore_version") { await restoreDocumentVersion(id, s(a.version_id), c.ctx.id); return { result: { restored_version: true }, entity: "workspace_document", recordId: id }; }
      await deleteDocument(id);
      return { result: { trashed: true, title: doc.title }, entity: "workspace_document", recordId: id, before: { title: doc.title }, after: null };
    },
  },
  {
    name: "cmi_portfolio_reorder",
    title: "Reorder the portfolio",
    description: "Set the order of projects on the public portfolio page: every portfolio id, first to last.",
    risk: "high",
    openWorld: true,
    available: (c) => isAdmin(c) && canManageSiteContent(c.ctx.email),
    inputSchema: () => obj({ ids: { type: "array", items: { type: "string" }, description: "Portfolio ids in order" } }, ["ids"]),
    preview: async (a): Promise<Preview> => {
      const ids = (Array.isArray(a.ids) ? a.ids : []).map(String);
      const { data } = await sb().from("portfolio").select("id, title").is("deleted_at", null);
      const known = new Map((data ?? []).map((p) => [p.id as string, p.title as string]));
      if (ids.length !== known.size || new Set(ids).size !== ids.length || ids.some((i) => !known.has(i))) throw new Error(`List all ${known.size} portfolio ids once each.`);
      return { summary: `Reorder the ${ids.length} projects on the public portfolio.`, details: { order: ids.map((i) => known.get(i)) } };
    },
    execute: async (a) => { await reorderPortfolio((a.ids as unknown[]).map(String)); return { result: { reordered: true }, entity: "portfolio_item" }; },
  },
];

export function moreContentTools(): McpTool[] {
  return [...cardTools, ...bookingTools, ...contentTools];
}
