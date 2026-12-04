import { sessionCanManageSiteContent } from "@/lib/site-content/guard";
import { notFound, redirect } from "next/navigation";
import { getSessionStaff } from "@/lib/auth/server-session";
import { isFeatureEnabled } from "@/lib/flags";
import { getEditorRow, listVersions } from "@/lib/site-editor/data";
import { canDraft, canPublish, editorPage, SITE_EDITOR_FLAG } from "@/lib/site-editor/pages";
import { SiteEditor } from "@/components/site-editor/site-editor";

export const metadata = { title: "Website editor — CMI Dashboard" };
export const dynamic = "force-dynamic";

export default async function WebsiteEditorPage({ params }: { params: Promise<{ page: string }> }) {
  const staff = await getSessionStaff();
  if (!staff) redirect("/login");
  const page = editorPage((await params).page);
  if (!page || !canDraft(staff.role_slug, staff.email) || !(await sessionCanManageSiteContent()) || !(await isFeatureEnabled(SITE_EDITOR_FLAG))) notFound();
  const [row, versions] = await Promise.all([getEditorRow(page.key), listVersions(page.key)]);
  return <SiteEditor page={page} initial={{ row, versions }} canPublish={canPublish(staff.role_slug, staff.email)} />;
}
