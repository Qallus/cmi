import { readBody, yellowBus } from "@/lib/yellow-bus/access";
import { createItem, keyReady, listItems } from "@/lib/yellow-bus/data";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return yellowBus(req, async () => ({ items: await listItems(), keyReady: keyReady() }));
}

export async function POST(req: Request) {
  return yellowBus(req, async (actor) => ({ item: await createItem(await readBody(req), actor) }), 201);
}
