// Back up now (Settings → Backups). Super Admins only. Starts the same backup as
// the schedule and answers at once; the copy carries on in the background.
import { NextResponse } from "next/server";
import { requireAdmin, AuthError } from "@/lib/auth/require-admin";
import { isFeatureEnabled } from "@/lib/flags";
import { backupConfigured, runBackup, startRun } from "@/lib/backup/run";
import { BACKUP_FLAG } from "@/lib/backup/rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { user, staff } = await requireAdmin(request);
    if (staff.role_slug !== "super_admin") throw new AuthError("Only a Super Admin can start a backup.", 403);
    if (!(await isFeatureEnabled(BACKUP_FLAG))) return NextResponse.json({ error: "Backups are switched off (Features → office_backup)." }, { status: 409 });
    if (!backupConfigured()) return NextResponse.json({ error: "The office server isn't connected (S3_* settings in Coolify)." }, { status: 503 });
    const startedBy = String(staff.display_name ?? user.email ?? "Staff");
    const id = await startRun({ kind: "manual", startedBy });
    if (!id) return NextResponse.json({ error: "A backup is already running." }, { status: 409 });
    void runBackup(id, { kind: "manual", startedBy }).catch((e) => console.error("[backup] manual run", e));
    return NextResponse.json({ ok: true, started: id }, { status: 202 });
  } catch (err) {
    const e = err as AuthError;
    return NextResponse.json({ error: e.message }, { status: e.status ?? 500 });
  }
}
