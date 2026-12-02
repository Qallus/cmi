import { notFound, redirect } from "next/navigation";
import { getSessionStaff } from "@/lib/auth/server-session";
import { canManageAccounts } from "@/lib/users/account-rules";
import { loadUsersData } from "@/lib/users/data";
import { getDemoUsersData } from "@/lib/users/demo-data";
import { UsersClient } from "./users-client";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const staff = await getSessionStaff();
  if (!staff) redirect("/login");
  if (!canManageAccounts(staff.role_slug)) notFound();
  try {
    const data = await loadUsersData();
    return <UsersClient initialData={data} demoMode={false} />;
  } catch (error) {
    return <UsersClient initialData={getDemoUsersData()} demoMode={true} setupMessage={error instanceof Error ? error.message : "User management is running in demo mode."} />;
  }
}
