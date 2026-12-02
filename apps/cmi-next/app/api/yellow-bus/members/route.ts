import { readBody, yellowBus } from "@/lib/yellow-bus/access";
import { addMember, listMembers, removeMember } from "@/lib/yellow-bus/data";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return yellowBus(req, () => listMembers());
}

export async function POST(req: Request) {
  return yellowBus(req, async (actor) => { await addMember(String((await readBody(req)).id ?? ""), actor); return listMembers(); });
}

export async function DELETE(req: Request) {
  return yellowBus(req, async (actor) => { await removeMember(new URL(req.url).searchParams.get("id") ?? "", actor); return listMembers(); });
}
