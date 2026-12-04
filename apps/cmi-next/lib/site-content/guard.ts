// Server checks for Site Content routes and pages. Uses the sign-in email from
// the verified session, not the editable staff record.
import { NextResponse } from "next/server";
import { requireAdmin, AuthError } from "@/lib/auth/require-admin";
import { getStaffSession } from "@/lib/auth/guard";
import { canManageSiteContent, SITE_CONTENT_DENIED } from "./access";

/** For routes that take the request. Throws a 403 AuthError for anyone else. */
export async function requireSiteContent(request: Request) {
  const session = await requireAdmin(request);
  if (!canManageSiteContent(session.user.email)) throw new AuthError(SITE_CONTENT_DENIED, 403);
  return session;
}

/** For routes and pages without the request (reads the session cookie). Null when allowed. */
export async function denyUnlessSiteContent(): Promise<NextResponse | null> {
  try {
    const { user } = await getStaffSession();
    if (!canManageSiteContent(user.email)) return NextResponse.json({ error: SITE_CONTENT_DENIED }, { status: 403 });
    return null;
  } catch (err) {
    const e = err as AuthError;
    return NextResponse.json({ error: e.message ?? "Unauthorized." }, { status: e.status ?? 401 });
  }
}

/** For server pages: true when the signed-in person manages Site Content. */
export async function sessionCanManageSiteContent(): Promise<boolean> {
  try {
    const { user } = await getStaffSession();
    return canManageSiteContent(user.email);
  } catch {
    return false;
  }
}
