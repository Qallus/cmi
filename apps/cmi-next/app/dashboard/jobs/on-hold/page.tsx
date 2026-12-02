import "leaflet/dist/leaflet.css";
import { notFound, redirect } from "next/navigation";
import { getSessionStaff } from "@/lib/auth/server-session";
import { isFeatureEnabled } from "@/lib/flags";
import { loadJobList } from "@/lib/jobs/data";
import { jobTabCounts, LIFECYCLE_FLAG, pickableStatuses } from "@/lib/jobs/lifecycle";
import { ALL_JOB_STATUSES, JOB_STATUS_META } from "@/lib/jobs/status";
import { arizonaToday } from "@/lib/jobs/warranty";
import { WRITE_ROLES } from "@/lib/records-io/fields";
import { JobsOnHold } from "@/components/jobs/hold-pages";

export const metadata = { title: "Jobs on hold — CMI Dashboard" };
export const dynamic = "force-dynamic";

export default async function JobsOnHoldPage() {
  if (!(await isFeatureEnabled(LIFECYCLE_FLAG))) notFound();
  const staff = await getSessionStaff();
  if (!staff) redirect("/login");
  const rows = await loadJobList();
  return <JobsOnHold rows={rows.filter((j) => j.status === "on_hold")} counts={jobTabCounts(rows)} today={arizonaToday()}
    statuses={pickableStatuses(ALL_JOB_STATUSES).map((s) => ({ value: s, label: JOB_STATUS_META[s].label }))} canWrite={WRITE_ROLES.jobs.includes(staff.role_slug)} />;
}
