// Website editor storage: draft, publish, go back. Server only. Callers check
// the role (canDraft / canPublish in pages.ts).
import { cache } from "react";
import { revalidatePath } from "next/cache";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { isFeatureEnabled } from "@/lib/flags";
import { applyEdits, changedSpots, editorPage, SITE_EDITOR_FLAG, type Values } from "./pages";

export class SiteEditorError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
type Actor = { id: string; name: string };
export type EditorRow = {
  page: string; draft: Values; published: Values; rev: number; preview_token: string;
  updated_by_name: string | null; updated_at: string; published_by_name: string | null; published_at: string | null;
};
export type EditorVersion = { id: string; note: string | null; created_by_name: string | null; created_at: string };

const COLS = "page, draft, published, rev, preview_token, updated_by_name, updated_at, published_by_name, published_at";
const sb = () => getSupabaseAdmin();
const fail = (e: { message: string }): never => { console.error("[site-editor]", e.message); throw new SiteEditorError("Something went wrong. Try again.", 500); };
const changed = () => new SiteEditorError("Someone else just changed this page. Reload to see their changes.", 409);

/** What the live page shows. Any problem, or the flag off, means the wording in the code. */
export const publishedValues = cache(async (page: string): Promise<Values> => {
  try {
    if (!(await isFeatureEnabled(SITE_EDITOR_FLAG))) return {};
    const { data } = await sb().from("site_editor_pages").select("published").eq("page", page).maybeSingle();
    return (data?.published as Values | undefined) ?? {};
  } catch {
    return {};
  }
});

/** The draft behind a private preview link, or null when the link isn't right. */
export async function previewValues(page: string, token: string): Promise<Values | null> {
  if (!/^[0-9a-f]{32}$/.test(token) || !editorPage(page) || !(await isFeatureEnabled(SITE_EDITOR_FLAG))) return null;
  const { data } = await sb().from("site_editor_pages").select("draft").eq("page", page).eq("preview_token", token).maybeSingle();
  return data ? (data.draft as Values) : null;
}

export async function getEditorRow(page: string): Promise<EditorRow> {
  if (!editorPage(page)) throw new SiteEditorError("No page with that name.", 404);
  const { data, error } = await sb().from("site_editor_pages").select(COLS).eq("page", page).maybeSingle();
  if (error) fail(error);
  if (data) return data as EditorRow;
  // First time this page is opened.
  const made = await sb().from("site_editor_pages").upsert({ page }, { onConflict: "page", ignoreDuplicates: true });
  if (made.error) fail(made.error);
  const again = await sb().from("site_editor_pages").select(COLS).eq("page", page).single();
  if (again.error) fail(again.error);
  return again.data as EditorRow;
}

export async function listVersions(page: string): Promise<EditorVersion[]> {
  const { data, error } = await sb().from("site_editor_versions").select("id, note, created_by_name, created_at").eq("page", page).order("created_at", { ascending: false }).limit(50);
  if (error) fail(error);
  return (data ?? []) as EditorVersion[];
}

async function write(page: string, rev: number, patch: Record<string, unknown>): Promise<EditorRow> {
  const { data, error } = await sb().from("site_editor_pages").update({ ...patch, rev: rev + 1 }).eq("page", page).eq("rev", rev).select(COLS).maybeSingle();
  if (error) fail(error);
  if (!data) throw changed();
  return data as EditorRow;
}
const stamp = (a: Actor) => ({ updated_by: a.id, updated_by_name: a.name, updated_at: new Date().toISOString() });

export async function saveDraft(page: string, edits: Record<string, unknown>, rev: number, actor: Actor): Promise<EditorRow> {
  const row = await getEditorRow(page);
  if (row.rev !== rev) throw changed();
  let draft: Values;
  try { draft = applyEdits(page, row.draft, edits); } catch (e) { throw new SiteEditorError((e as Error).message); }
  return write(page, rev, { draft, ...stamp(actor) });
}

/** Throw away the draft's changes: back to what's live. */
export async function discardDraft(page: string, rev: number, actor: Actor): Promise<EditorRow> {
  const row = await getEditorRow(page);
  return write(page, rev, { draft: row.published, ...stamp(actor) });
}

/** Put an earlier version (or "original", the wording in the code) in the draft. Publishing is a separate step. */
export async function draftFromVersion(page: string, versionId: string, rev: number, actor: Actor): Promise<EditorRow> {
  let draft: Values = {};
  if (versionId !== "original") {
    const { data } = await sb().from("site_editor_versions").select("content").eq("page", page).eq("id", versionId).maybeSingle();
    if (!data) throw new SiteEditorError("That version isn't from this page.", 404);
    // Only spots that still exist, checked again.
    for (const [k, v] of Object.entries(data.content as Values)) { try { draft = applyEdits(page, draft, { [k]: v }); } catch { /* no longer on the page */ } }
  }
  return write(page, rev, { draft, ...stamp(actor) });
}

/** Make the draft live and keep a version. `rev` is the draft the person looked at. */
export async function publishDraft(page: string, rev: number, actor: Actor, note?: string | null): Promise<EditorRow> {
  const row = await getEditorRow(page);
  if (row.rev !== rev) throw changed();
  if (!changedSpots(page, row.published, row.draft).length) throw new SiteEditorError("There's nothing new to publish.", 409);
  const v = await sb().from("site_editor_versions").insert({ page, content: row.draft, note: note?.trim().slice(0, 200) || null, created_by: actor.id, created_by_name: actor.name }).select("id").single();
  if (v.error) fail(v.error);
  try {
    const out = await write(page, rev, { published: row.draft, published_by_name: actor.name, published_at: new Date().toISOString() });
    revalidatePath(editorPage(page)!.path);
    return out;
  } catch (e) {
    // Not published, so it isn't a version.
    if (e instanceof SiteEditorError) await sb().from("site_editor_versions").delete().eq("id", v.data!.id);
    throw e;
  }
}
