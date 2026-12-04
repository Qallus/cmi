// Website editor for Claude (and Bolt): the wording and photos on the hand-built
// pages. Admins draft; only a Super Admin publishes, after a preview.
import { publicAppUrl } from "@/lib/twilio";
import { isFeatureEnabled } from "@/lib/flags";
import { draftFromVersion, getEditorRow, listVersions, publishDraft, saveDraft } from "@/lib/site-editor/data";
import { canDraft, canPublish, changedSpots, EDITOR_PAGES, editorPage, SITE_EDITOR_FLAG, spotsOf, textFor } from "@/lib/site-editor/pages";
import type { McpCaller } from "./auth";
import type { Preview } from "./actions";
import type { McpTool } from "./tools";

type Json = Record<string, unknown>;
const obj = (properties: Json = {}, required: string[] = []) => ({ type: "object", properties, required });
const str = (description: string) => ({ type: "string", description });
const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const pageArg = { type: "string", enum: EDITOR_PAGES.map((p) => p.key), description: "Which page" };
const on = () => isFeatureEnabled(SITE_EDITOR_FLAG);
const drafters = async (c: McpCaller) => canDraft(c.ctx.role, c.ctx.email) && (await on());
const actorOf = (c: McpCaller) => ({ id: c.ctx.id, name: c.ctx.displayName || c.ctx.email });
const previewUrl = (page: string, token: string) => `${publicAppUrl()}/site-preview/${page}?token=${token}`;

export function siteEditorTools(): McpTool[] {
  return [
    {
      name: "cmi_site_text_read",
      title: "Read a website page's wording",
      description: "The editable wording and photos on a main website page (Home): each spot's key, label, live wording and draft wording, what's waiting to be published, the private preview link and past versions.",
      risk: "read",
      available: drafters,
      inputSchema: () => obj({ page: pageArg }, ["page"]),
      run: async (a) => {
        const page = editorPage(s(a.page));
        if (!page) throw new Error("No page with that name.");
        const [row, versions] = await Promise.all([getEditorRow(page.key), listVersions(page.key)]);
        const live = textFor(page.key, row.published), draft = textFor(page.key, row.draft);
        return { result: {
          page: page.key, to_publish: changedSpots(page.key, row.published, row.draft), preview: previewUrl(page.key, row.preview_token), versions,
          spots: spotsOf(page).map((x) => ({ key: x.key, label: x.label, kind: x.kind, live: live(x.key), ...(draft(x.key) !== live(x.key) ? { draft: draft(x.key) } : {}) })),
        } };
      },
    },
    {
      name: "cmi_site_text_draft",
      title: "Draft website wording",
      description: "Admins: save changes to a main website page's draft. values: {spot key: new wording}; blank goes back to the original. Or version: a version id (or \"original\") to put in the draft. Nothing goes live: share the preview link, then a Super Admin publishes.",
      risk: "write",
      available: drafters,
      inputSchema: () => obj({ page: pageArg, values: { type: "object", additionalProperties: { type: "string" } }, version: str("Version id, or original") }, ["page"]),
      run: async (a, c) => {
        const before = await getEditorRow(s(a.page));
        const values = (a.values as Json) ?? {};
        if (!s(a.version) && !Object.keys(values).length) throw new Error("Nothing to change.");
        let row = before;
        if (s(a.version)) row = await draftFromVersion(before.page, s(a.version), row.rev, actorOf(c));
        if (Object.keys(values).length) row = await saveDraft(before.page, values, row.rev, actorOf(c));
        return { result: { saved: true, to_publish: changedSpots(row.page, row.published, row.draft), preview: previewUrl(row.page, row.preview_token) }, entity: "site_text", recordId: row.page, before: before.draft, after: row.draft };
      },
    },
    {
      name: "cmi_site_text_publish",
      title: "Publish website wording",
      description: "Super Admin: make a main website page's draft live. Shows every change first. A version is kept, so it can be undone.",
      risk: "high",
      openWorld: true,
      available: async (c) => canPublish(c.ctx.role, c.ctx.email) && (await on()),
      inputSchema: () => obj({ page: pageArg, note: str("What changed (kept in the history)"), rev: { type: "integer", description: "Leave out" } }, ["page"]),
      preview: async (a): Promise<Preview> => {
        const row = await getEditorRow(s(a.page));
        const changes = changedSpots(row.page, row.published, row.draft);
        if (!changes.length) throw new Error("There's nothing new to publish.");
        // Kept with the stored arguments, so only the draft the person saw can go live.
        a.rev = row.rev;
        return { summary: `Publish ${changes.length} change${changes.length === 1 ? "" : "s"} to the ${editorPage(row.page)!.label} page of the website.`, details: { changes, preview: previewUrl(row.page, row.preview_token) }, entity: "site_text", recordId: row.page };
      },
      execute: async (a, c) => {
        const before = await getEditorRow(s(a.page));
        const row = await publishDraft(before.page, Number(a.rev), actorOf(c), s(a.note) || null);
        return { result: { published: true, page: row.page }, entity: "site_text", recordId: row.page, before: before.published, after: row.published };
      },
    },
  ];
}
