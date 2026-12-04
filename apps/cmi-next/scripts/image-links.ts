// Moves image links between the old sites and Supabase, using the list in
// docs/features/image-move/old-to-new.json. Each old link has its own new link,
// so it can be undone exactly. From apps/cmi-next:
//   npx tsx --env-file=.env.local scripts/image-links.ts check | apply | undo [backup folder]
// Database only; the links in the code are changed back with git.
import { readFileSync, writeFileSync } from "node:fs";
import { getSupabaseAdmin } from "@/lib/supabase/server";

const MAP = JSON.parse(readFileSync("../../docs/features/image-move/old-to-new.json", "utf8")) as { old: string; new: string }[];
const TABLES: [string, string[]][] = [["portfolio", ["gallery_images", "featured_image"]], ["email_templates", ["html", "blocks"]], ["staff_users", ["avatar_url"]],
  ["print_documents", ["html", "thumbnail_url", "blocks"]], ["team_members", ["profile_photo"]], ["blog_posts", ["featured_image"]]];
const [, , mode, backupDir] = process.argv;
// Longest first, so a link that starts with another is never half replaced.
const pairs = MAP.map((m) => (mode === "undo" ? [m.new, m.old] : [m.old, m.new]) as [string, string]).sort((a, b) => b[0].length - a[0].length);

/** Every string inside a value, with the links swapped. A link only counts when nothing else of a URL follows it. */
function swap(v: unknown): unknown {
  if (typeof v === "string") {
    let out = v;
    for (const [from, to] of pairs) {
      let i = out.indexOf(from);
      while (i >= 0) {
        const next = out[i + from.length];
        if (next === undefined || /[\s"'<>)\\,;`]|&(?=quot;|#)/.test(out.slice(i + from.length, i + from.length + 6).startsWith("&") ? out.slice(i + from.length, i + from.length + 6) : next)) {
          out = out.slice(0, i) + to + out.slice(i + from.length);
          i = out.indexOf(from, i + to.length);
        } else i = out.indexOf(from, i + from.length);
      }
    }
    return out;
  }
  if (Array.isArray(v)) return v.map(swap);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)]));
  return v;
}

(async () => {
  if (!["check", "apply", "undo"].includes(mode)) throw new Error("Use check, apply or undo.");
  const sb = getSupabaseAdmin(), backup: unknown[] = [], changes: { t: string; id: string; patch: Record<string, unknown> }[] = [];
  for (const [t, cols] of TABLES) {
    const { data, error } = await sb.from(t).select(["id", ...cols].join(","));
    if (error) throw new Error(`${t}: ${error.message}`);
    for (const row of data as unknown as Record<string, unknown>[]) {
      const patch: Record<string, unknown> = {}, before: Record<string, unknown> = {};
      for (const c of cols) { const n = swap(row[c]); if (JSON.stringify(n) !== JSON.stringify(row[c])) { patch[c] = n; before[c] = row[c]; } }
      if (Object.keys(patch).length) { changes.push({ t, id: String(row.id), patch }); backup.push({ table: t, id: row.id, before }); }
    }
  }
  const by: Record<string, number> = {};
  for (const c of changes) by[c.t] = (by[c.t] ?? 0) + 1;
  console.log(mode, "rows:", by);
  if (mode === "check") process.exit(0);
  if (backupDir) writeFileSync(`${backupDir}/rows-before-${mode}.json`, JSON.stringify(backup, null, 1));
  for (const c of changes) {
    const { error } = await sb.from(c.t).update(c.patch).eq("id", c.id);
    if (error) throw new Error(`${c.t} ${c.id}: ${error.message}`);
  }
  console.log("done");
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
