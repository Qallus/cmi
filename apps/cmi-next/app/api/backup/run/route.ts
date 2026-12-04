// The nightly backup, called by a Coolify Scheduled Task with AUTOMATION_SECRET.
// It starts the run and answers straight away; the copy carries on in the
// background, so a long first run can't time the task out.
// ?due=1 is the hourly task: it starts a backup only at the time and on the days
// set in Settings → Backups. Without it, a backup starts now (Execute Now).
// ?check=1 is the morning check: it alerts Super Admins if a scheduled backup
// didn't finish.
import { NextResponse } from "next/server";
import { authorizeAutomation } from "@/lib/automations/auth";
import { isFeatureEnabled } from "@/lib/flags";
import { backupConfigured, checkRecentBackup, runBackup, scheduledBackupDue, startRun } from "@/lib/backup/run";
import { BACKUP_FLAG } from "@/lib/backup/rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = authorizeAutomation(request);
  if (denied) return denied;
  if (!(await isFeatureEnabled(BACKUP_FLAG))) return NextResponse.json({ ok: true, skipped: "office_backup is off" });
  const params = new URL(request.url).searchParams;
  if (params.get("check") === "1") return NextResponse.json({ checked: true, ...(await checkRecentBackup()) });
  if (params.get("due") === "1" && !(await scheduledBackupDue())) return NextResponse.json({ ok: true, skipped: "not the scheduled time" });
  if (!backupConfigured()) return NextResponse.json({ error: "The office server isn't connected (S3_* settings)." }, { status: 503 });
  const id = await startRun({ kind: "nightly" });
  if (!id) return NextResponse.json({ ok: true, skipped: "a backup is already running" });
  void runBackup(id, { kind: "nightly" }).catch((e) => console.error("[backup]", e));
  return NextResponse.json({ ok: true, started: id }, { status: 202 });
}

export const POST = GET;
