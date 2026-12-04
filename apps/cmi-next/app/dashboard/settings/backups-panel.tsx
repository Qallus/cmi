// Settings → Backups. Loads the first view on the server; the client keeps it
// live (every 3 seconds while a backup runs).
import { backupOverview } from "@/lib/backup/status";
import { BackupsClient } from "./backups-client";

export async function BackupsPanel({ flagOn, canManage }: { flagOn: boolean; canManage: boolean }) {
  if (!flagOn) return <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">Turn on <strong>office_backup</strong> in the Features tab to back up to the office server.</p>;
  return <BackupsClient initial={await backupOverview()} canManage={canManage} />;
}
