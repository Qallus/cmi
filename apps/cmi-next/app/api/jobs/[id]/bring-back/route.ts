// Bring a job back from On Hold: to where it was, or to the status given.
import { NextResponse } from "next/server";
import { requireAdmin, AuthError } from "@/lib/auth/require-admin";
import { WRITE_ROLES } from "@/lib/records-io/fields";
import { bringBackJob, JobMoveError } from "@/lib/jobs/data";

function fail(err: unknown) {
  const e = err as AuthError & { status?: number };
  return NextResponse.json({ error: e.message }, { status: e.status ?? 500 });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user, staff } = await requireAdmin(request);
    if (!WRITE_ROLES.jobs.includes(staff.role_slug)) return NextResponse.json({ error: `Your role (${staff.role_slug}) can't move jobs.` }, { status: 403 });
    const { id } = await params;
    const body = (await request.json().catch(() => ({}))) as { status?: string };
    return NextResponse.json(await bringBackJob(id, body.status ?? null, { name: user.email, id: staff.id }, staff.role_slug));
  } catch (err) {
    if (err instanceof JobMoveError) return NextResponse.json({ error: err.message, ...err.problem }, { status: err.status });
    return fail(err);
  }
}
