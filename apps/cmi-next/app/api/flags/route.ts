// Public feature-flag read for client components to gate UI (nav entries, etc.).
// Returns only booleans keyed by flag name — no secrets. Feature on/off is not
// sensitive; the actual data behind a feature is still route-guarded.
import { NextResponse } from "next/server";
import { loadFlags } from "@/lib/flags";
import { getStaffSession } from "@/lib/auth/guard";
import { canManageSiteContent, SITE_CONTENT_ACCESS } from "@/lib/site-content/access";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const flags: Record<string, boolean> = { ...(await loadFlags()) };
    // Per person: whether the signed-in staff member manages Site Content.
    if ((request.headers.get("cookie") ?? "").includes("cmi-session")) {
      try { flags[SITE_CONTENT_ACCESS] = canManageSiteContent((await getStaffSession()).user.email); } catch { /* not staff */ }
    }
    return NextResponse.json({ flags }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ flags: {} });
  }
}
