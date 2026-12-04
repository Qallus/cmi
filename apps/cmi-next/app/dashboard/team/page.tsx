import { notFound } from "next/navigation";
import { sessionCanManageSiteContent } from "@/lib/site-content/guard";
import { loadTeamMembers } from "@/lib/team/data";
import { TeamClient } from "./team-client";

export const metadata = { title: "Team — CMI Dashboard" };

export const dynamic = "force-dynamic";

export default async function TeamPage() {
  if (!(await sessionCanManageSiteContent())) notFound();
  try {
    const members = await loadTeamMembers();
    return <TeamClient initialMembers={members} />;
  } catch {
    return <TeamClient initialMembers={[]} />;
  }
}
