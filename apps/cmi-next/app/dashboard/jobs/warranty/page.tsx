import "leaflet/dist/leaflet.css";
import { notFound, redirect } from "next/navigation";
import { getSessionStaff } from "@/lib/auth/server-session";
import { isFeatureEnabled } from "@/lib/flags";
import { loadJobList } from "@/lib/jobs/data";
import { jobTabCounts, LIFECYCLE_FLAG } from "@/lib/jobs/lifecycle";
import { loadWarrantyRows } from "@/lib/jobs/warranty-data";
import { arizonaToday, type WarrantyState } from "@/lib/jobs/warranty";
import { WarrantyPages } from "@/components/jobs/hold-pages";

export const metadata = { title: "Warranty — CMI Dashboard" };
export const dynamic = "force-dynamic";

export default async function WarrantyPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  if (!(await isFeatureEnabled(LIFECYCLE_FLAG))) notFound();
  if (!(await getSessionStaff())) redirect("/login");
  const { show } = await searchParams;
  const state: WarrantyState = show === "expired" || show === "needs_dates" ? show : "active";
  const [jobs, rows] = await Promise.all([loadJobList(), loadWarrantyRows()]);
  // A new page per tab, so search and filters start fresh.
  return <WarrantyPages key={state} rows={rows} counts={jobTabCounts(jobs)} state={state} today={arizonaToday()} />;
}
