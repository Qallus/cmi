// A job that isn't active work goes back to Pre-Con as Long Lead or Not Moving
// Forward (lib/handoff/move.ts). The job is archived with everything kept.
import { NextResponse } from "next/server";
import { requireAdmin, AuthError } from "@/lib/auth/require-admin";
import { WRITE_ROLES } from "@/lib/records-io/fields";
import { parkJob, MoveError } from "@/lib/handoff/move";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user, staff } = await requireAdmin(request);
    if (!WRITE_ROLES.jobs.includes(staff.role_slug)) return NextResponse.json({ error: `Your role (${staff.role_slug}) can't move jobs.` }, { status: 403 });
    const { id } = await params;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    return NextResponse.json(await parkJob(id, body, { name: user.email, id: staff.id }));
  } catch (err) {
    const e = err as (AuthError | MoveError) & { status?: number };
    return NextResponse.json({ error: e.message }, { status: e.status ?? 500 });
  }
}
