// Website editor. Admins draft; Super Admins publish.
import { SITE_CONTENT_DENIED } from "@/lib/site-content/access";
import { NextResponse } from "next/server";
import { requireAdmin, AuthError } from "@/lib/auth/require-admin";
import { isFeatureEnabled } from "@/lib/flags";
import { discardDraft, draftFromVersion, getEditorRow, listVersions, publishDraft, saveDraft } from "@/lib/site-editor/data";
import { canDraft, canPublish, SITE_EDITOR_FLAG } from "@/lib/site-editor/pages";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ page: string }> };

async function editor(request: Request) {
  const { user, staff } = await requireAdmin(request);
  if (!canDraft(staff.role_slug, user.email)) throw new AuthError(SITE_CONTENT_DENIED, 403);
  if (!(await isFeatureEnabled(SITE_EDITOR_FLAG))) throw new AuthError("The website editor isn't turned on.", 404);
  return { actor: { id: staff.id as string, name: (user.email ?? "Staff") as string }, role: staff.role_slug as string, email: user.email as string };
}
const state = async (page: string) => ({ row: await getEditorRow(page), versions: await listVersions(page) });
function fail(err: unknown) {
  const e = err as Error & { status?: number };
  return NextResponse.json({ error: e.message }, { status: e.status ?? 500 });
}

export async function GET(request: Request, { params }: Ctx) {
  try {
    await editor(request);
    return NextResponse.json(await state((await params).page));
  } catch (err) { return fail(err); }
}

export async function PATCH(request: Request, { params }: Ctx) {
  try {
    const { actor } = await editor(request);
    const { page } = await params;
    const b = (await request.json().catch(() => ({}))) as { values?: Record<string, unknown>; rev?: number };
    if (!b.values || typeof b.values !== "object" || Array.isArray(b.values)) return NextResponse.json({ error: "Nothing to save." }, { status: 400 });
    await saveDraft(page, b.values, Number(b.rev), actor);
    return NextResponse.json(await state(page));
  } catch (err) { return fail(err); }
}

export async function POST(request: Request, { params }: Ctx) {
  try {
    const { actor, role, email } = await editor(request);
    const { page } = await params;
    const b = (await request.json().catch(() => ({}))) as { action?: string; rev?: number; version?: string; note?: string };
    const rev = Number(b.rev);
    if (b.action === "publish") {
      if (!canPublish(role, email)) return NextResponse.json({ error: "Only a Super Admin can publish." }, { status: 403 });
      await publishDraft(page, rev, actor, typeof b.note === "string" ? b.note : null);
    } else if (b.action === "discard") await discardDraft(page, rev, actor);
    else if (b.action === "use_version") await draftFromVersion(page, String(b.version ?? ""), rev, actor);
    else return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    return NextResponse.json(await state(page));
  } catch (err) { return fail(err); }
}
