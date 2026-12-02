import "leaflet/dist/leaflet.css";
import { notFound, redirect } from "next/navigation";
import { getSessionStaff } from "@/lib/auth/server-session";
import { isFeatureEnabled } from "@/lib/flags";
import { loadDeals } from "@/lib/deals/data";
import { canWriteDeals } from "@/lib/deals/roles";
import { DEAL_STAGE_META, DEAL_STAGES } from "@/lib/deals/stages";
import { dealValueMid, formatDealValue } from "@/lib/deals/value";
import { LIFECYCLE_FLAG } from "@/lib/jobs/lifecycle";
import { arizonaToday } from "@/lib/jobs/warranty";
import { loadAssignableStaff } from "@/lib/staff/assignable";
import { DealsOnHold } from "@/components/jobs/hold-pages";

export const metadata = { title: "Pipeline on hold — CMI Dashboard" };
export const dynamic = "force-dynamic";

export default async function PipelineOnHoldPage() {
  if (!(await isFeatureEnabled(LIFECYCLE_FLAG))) notFound();
  const staff = await getSessionStaff();
  if (!staff) redirect("/login");
  const [deals, owners] = await Promise.all([loadDeals(), loadAssignableStaff()]);
  const name = new Map(owners.map((o) => [o.id, o.name]));
  const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  return <DealsOnHold today={arizonaToday()} canWrite={canWriteDeals(staff.role_slug)}
    stages={DEAL_STAGES.filter((s) => DEAL_STAGE_META[s].open).map((s) => ({ value: s, label: DEAL_STAGE_META[s].label }))}
    rows={deals.filter((d) => d.stage === "on_hold").map((d) => ({
      id: d.id, title: d.title, job_number: d.job_number, reason: d.on_hold_reason ?? null, from: d.on_hold_from ?? null, since: d.on_hold_at ?? null,
      until: d.on_hold_until ?? null, owner: d.owner_id ? name.get(d.owner_id) ?? null : null, job_type: d.job_type, value: formatDealValue(d, money) ?? "—", amount: dealValueMid(d) ?? 0,
      lat: d.latitude, lng: d.longitude, address: d.full_address,
    }))} />;
}
