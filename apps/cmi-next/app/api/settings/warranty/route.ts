// The default warranty length (Settings → Warranty). Staff read; Super Admins change.
import { NextResponse } from "next/server";
import { requireAdmin, AuthError } from "@/lib/auth/require-admin";
import { canEditWarranty } from "@/lib/jobs/warranty";
import { loadWarrantySettings, saveWarrantySettings } from "@/lib/jobs/warranty-data";

function fail(err: unknown) {
  const e = err as AuthError & { status?: number };
  return NextResponse.json({ error: e.message }, { status: e.status ?? 500 });
}

export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    return NextResponse.json(await loadWarrantySettings());
  } catch (err) { return fail(err); }
}

export async function PATCH(request: Request) {
  try {
    const { user, staff } = await requireAdmin(request);
    if (!canEditWarranty(staff.role_slug)) return NextResponse.json({ error: "Only a Super Admin can change the warranty length." }, { status: 403 });
    const body = (await request.json()) as { default_months?: unknown };
    return NextResponse.json(await saveWarrantySettings(body.default_months, { name: user.email, id: staff.id }));
  } catch (err) { return fail(err); }
}
