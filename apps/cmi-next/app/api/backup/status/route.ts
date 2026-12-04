// Settings → Backups polls this while a backup runs. Admins and Super Admins.
import { NextResponse } from "next/server";
import { requireAdmin, AuthError } from "@/lib/auth/require-admin";
import { backupOverview } from "@/lib/backup/status";
import { storageAreas } from "@/lib/backup/run";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { staff } = await requireAdmin(request);
    if (!["super_admin", "admin"].includes(staff.role_slug)) throw new AuthError("Only Admins and Super Admins can see backups.", 403);
    const overview = await backupOverview();
    const areas = new URL(request.url).searchParams.get("areas") === "1" ? await storageAreas().catch(() => []) : undefined;
    return NextResponse.json({ ...overview, areas }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    const e = err as AuthError;
    return NextResponse.json({ error: e.message }, { status: e.status ?? 500 });
  }
}
