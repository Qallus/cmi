// Put a deal on hold (POST) or bring it back (DELETE, optional ?stage=).
import { NextResponse } from "next/server";
import { requireAdmin, AuthError } from "@/lib/auth/require-admin";
import { bringBackDeal, holdDeal } from "@/lib/deals/data";
import { canWriteDeals } from "@/lib/deals/roles";
import { isFeatureEnabled } from "@/lib/flags";
import { LIFECYCLE_FLAG } from "@/lib/jobs/lifecycle";
import { cleanDate } from "@/lib/jobs/warranty";

function fail(err: unknown) {
  const e = err as AuthError & { status?: number };
  return NextResponse.json({ error: e.message }, { status: e.status ?? 500 });
}

type Ctx = { params: Promise<{ id: string }> };

async function writer(request: Request) {
  const { user, staff } = await requireAdmin(request);
  if (!canWriteDeals(staff.role_slug)) throw new AuthError(`Your role (${staff.role_slug}) can't move deals.`, 403);
  return { name: user.email, id: staff.id };
}

export async function POST(request: Request, { params }: Ctx) {
  try {
    const actor = await writer(request);
    if (!(await isFeatureEnabled(LIFECYCLE_FLAG))) return NextResponse.json({ error: "On Hold is not turned on yet." }, { status: 404 });
    const body = (await request.json().catch(() => ({}))) as { reason?: unknown; until?: unknown };
    return NextResponse.json(await holdDeal((await params).id, { reason: typeof body.reason === "string" ? body.reason : "", until: cleanDate(body.until) }, actor));
  } catch (err) { return fail(err); }
}

export async function DELETE(request: Request, { params }: Ctx) {
  try {
    const actor = await writer(request);
    return NextResponse.json(await bringBackDeal((await params).id, new URL(request.url).searchParams.get("stage"), actor));
  } catch (err) { return fail(err); }
}
