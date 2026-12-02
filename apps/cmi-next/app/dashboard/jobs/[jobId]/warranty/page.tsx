import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSessionStaff } from "@/lib/auth/server-session";
import { isFeatureEnabled } from "@/lib/flags";
import { getJob } from "@/lib/jobs/data";
import { LIFECYCLE_FLAG } from "@/lib/jobs/lifecycle";
import { canEditWarranty } from "@/lib/jobs/warranty";
import { loadJobWarranty } from "@/lib/jobs/warranty-data";
import { JobWarrantyPanel } from "@/components/jobs/job-warranty-panel";
import { JobDetailNav } from "../job-detail-nav";

export const metadata = { title: "Warranty — CMI Dashboard" };
export const dynamic = "force-dynamic";

const TRIAGE_ROLES = ["super_admin", "admin", "project_manager", "superintendent"];

export default async function JobWarrantyPage({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  const staff = await getSessionStaff();
  if (!staff) redirect("/login");
  const job = await getJob(jobId);
  if (!job) notFound();
  const on = await isFeatureEnabled(LIFECYCLE_FLAG);
  return (
    <div className="flex h-[calc(100vh-56px)] flex-col">
      <JobDetailNav jobId={job.id} active="warranty" />
      <div className="flex-1 overflow-auto p-4 md:p-6">
        <Link href={`/dashboard/jobs/${job.id}/summary`} className="text-xs text-muted-foreground hover:text-foreground">← {job.job_name}</Link>
        <h1 className="mb-4 mt-1 font-display text-2xl font-semibold tracking-tight">Warranty</h1>
        <div className="max-w-4xl">
          {on
            ? <JobWarrantyPanel jobId={job.id} initial={await loadJobWarranty(job.id)} canEdit={canEditWarranty(staff.role_slug)} canTriage={TRIAGE_ROLES.includes(staff.role_slug)} />
            : <p className="rounded-lg border border-border bg-card p-5 text-sm text-muted-foreground">Warranty requests are on this job&apos;s <Link className="text-accent hover:underline" href={`/dashboard/jobs/${job.id}/client-portal`}>Client Portal</Link> page.</p>}
        </div>
      </div>
    </div>
  );
}
