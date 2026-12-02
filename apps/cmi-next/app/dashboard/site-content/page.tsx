import { getSupabaseAdmin } from "@/lib/supabase/server";
import { SiteContentHub } from "./site-content-hub";
import { SitePagesPanel } from "./site-pages-panel";
import { getSessionStaff } from "@/lib/auth/server-session";
import { listPages, type SitePage } from "@/lib/site-pages/data";
import { isFeatureEnabled } from "@/lib/flags";
import { canDraft, EDITOR_PAGES, SITE_EDITOR_FLAG } from "@/lib/site-editor/pages";
import Link from "next/link";

export const metadata = { title: "Site Content — CMI Dashboard" };

export type ContentBlock = {
  id: string;
  key: string;
  type: string;
  title: string | null;
  subtitle: string | null;
  body: string | null;
  button_label: string | null;
  button_url: string | null;
  image_url: string | null;
  pages: string | null;
  enabled: boolean;
  created_at: string;
  updated_at: string;
};

async function loadBlocks(): Promise<ContentBlock[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from("site_content_blocks").select("*").order("type").order("key");
  if (error) throw new Error(error.message);
  return (data ?? []) as ContentBlock[];
}

export const dynamic = "force-dynamic";

export default async function SiteContentPage() {
  // Landing pages are a Super Admin feature (managed through Claude).
  const staff = await getSessionStaff();
  const pages: SitePage[] | null = staff?.role_slug === "super_admin" ? await listPages().catch(() => []) : null;
  const editorOn = canDraft(staff?.role_slug) && (await isFeatureEnabled(SITE_EDITOR_FLAG));
  const panel = (
    <>
      {editorOn ? (
        <section className="mx-4 mt-4 rounded-lg border border-border bg-card p-4 md:mx-6">
          <h2 className="font-semibold">Website pages</h2>
          <p className="text-xs text-muted-foreground">Change the wording and photos, preview, then publish. More pages are coming.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {EDITOR_PAGES.map((p) => <Link key={p.key} href={`/dashboard/site-content/editor/${p.key}`} className="inline-flex h-9 items-center rounded-md border border-border px-4 text-sm font-medium hover:border-accent hover:text-accent">{p.label}</Link>)}
          </div>
        </section>
      ) : null}
      {pages ? <SitePagesPanel pages={pages} /> : null}
    </>
  );
  try {
    const blocks = await loadBlocks();
    return <>{panel}<SiteContentHub initialBlocks={blocks} /></>;
  } catch {
    return <>{panel}<SiteContentHub initialBlocks={[]} /></>;
  }
}
