// A job's warranty: dates, length and extensions. Staff read; Super Admins change.
import { NextResponse } from "next/server";
import { requireAdmin, AuthError } from "@/lib/auth/require-admin";
import { canEditWarranty } from "@/lib/jobs/warranty";
import { addExtension, loadJobWarranty, removeExtension, setJobWarranty } from "@/lib/jobs/warranty-data";

function fail(err: unknown) {
  const e = err as AuthError & { status?: number };
  return NextResponse.json({ error: e.message }, { status: e.status ?? 500 });
}

type Ctx = { params: Promise<{ id: string }> };

async function superAdmin(request: Request) {
  const { user, staff } = await requireAdmin(request);
  if (!canEditWarranty(staff.role_slug)) throw new AuthError("Only a Super Admin can change a warranty.", 403);
  return { name: user.email, id: staff.id };
}

export async function GET(request: Request, { params }: Ctx) {
  try {
    await requireAdmin(request);
    return NextResponse.json(await loadJobWarranty((await params).id));
  } catch (err) { return fail(err); }
}

export async function PATCH(request: Request, { params }: Ctx) {
  try {
    const actor = await superAdmin(request);
    const { id } = await params;
    await setJobWarranty(id, (await request.json()) as Record<string, unknown>, actor);
    return NextResponse.json(await loadJobWarranty(id));
  } catch (err) { return fail(err); }
}

export async function POST(request: Request, { params }: Ctx) {
  try {
    const actor = await superAdmin(request);
    const { id } = await params;
    await addExtension(id, (await request.json()) as Record<string, unknown>, actor);
    return NextResponse.json(await loadJobWarranty(id), { status: 201 });
  } catch (err) { return fail(err); }
}

export async function DELETE(request: Request, { params }: Ctx) {
  try {
    const actor = await superAdmin(request);
    const { id } = await params;
    const ext = new URL(request.url).searchParams.get("extension");
    if (!ext) return NextResponse.json({ error: "Which extension?" }, { status: 400 });
    await removeExtension(id, ext, actor);
    return NextResponse.json(await loadJobWarranty(id));
  } catch (err) { return fail(err); }
}
