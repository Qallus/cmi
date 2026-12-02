import { yellowBus } from "@/lib/yellow-bus/access";
import { listAudit } from "@/lib/yellow-bus/data";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return yellowBus(req, async () => ({ events: await listAudit() }));
}
