// Backup schedule and what's included (Settings → Backups). Super Admins only.
import { NextResponse } from "next/server";
import { requireAdmin, AuthError } from "@/lib/auth/require-admin";
import { saveBackupSettings } from "@/lib/backup/run";
import { describeSchedule, type BackupSettings } from "@/lib/backup/rules";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  try {
    const { staff } = await requireAdmin(request);
    if (staff.role_slug !== "super_admin") throw new AuthError("Only a Super Admin can change backup settings.", 403);
    const body = (await request.json().catch(() => ({}))) as Partial<BackupSettings>;
    const settings = await saveBackupSettings(body, staff.id as string);
    return NextResponse.json({ settings, schedule: describeSchedule(settings) });
  } catch (err) {
    const e = err as AuthError;
    return NextResponse.json({ error: e.message }, { status: e.status ?? 400 });
  }
}
