// Who may use Yellow Bus: an active Super Admin who is on its list and signed
// in with the email they were added under (see isMember). Everyone
// else gets a plain 404, so the API doesn't reveal that it exists.
import { NextResponse } from "next/server";
import { requireAdmin, AuthError } from "@/lib/auth/require-admin";
import { clientIp } from "@/lib/spam/turnstile";
import { isMember, YellowBusError, type Actor } from "./data";

const HEADERS = { "Cache-Control": "no-store, private" };

export async function canUseYellowBus(staff: { id: string; email: string; role_slug: string } | null | undefined): Promise<boolean> {
  return !!staff && staff.role_slug === "super_admin" && (await isMember(staff.id, staff.email));
}

/** Run a Yellow Bus route: check access, answer as JSON, never cache. */
export async function yellowBus(req: Request, fn: (actor: Actor) => Promise<unknown>, status = 200): Promise<NextResponse> {
  try {
    const { staff, user } = await requireAdmin(req);
    if (staff.status !== "active" || !(await canUseYellowBus({ id: staff.id as string, email: user.email ?? "", role_slug: staff.role_slug as string }))) {
      throw new YellowBusError("Not found.", 404);
    }
    const actor: Actor = { id: staff.id as string, name: (staff.display_name as string | null) || user.email || "Staff", ip: clientIp(req.headers) };
    return NextResponse.json(await fn(actor), { status, headers: HEADERS });
  } catch (err) {
    if (err instanceof YellowBusError || err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status, headers: HEADERS });
    console.error("[yellow-bus] unexpected error");
    return NextResponse.json({ error: "Something went wrong." }, { status: 500, headers: HEADERS });
  }
}

export async function readBody(req: Request): Promise<Record<string, unknown>> {
  const b: unknown = await req.json().catch(() => null);
  return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : {};
}
