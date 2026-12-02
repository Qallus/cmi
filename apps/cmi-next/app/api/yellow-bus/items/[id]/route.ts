import { readBody, yellowBus } from "@/lib/yellow-bus/access";
import { deleteItem, updateItem } from "@/lib/yellow-bus/data";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Edit, or { archived: true | false }. Secrets: left out keeps, "" clears. */
export async function PATCH(req: Request, { params }: Ctx) {
  return yellowBus(req, async (actor) => ({ item: await updateItem((await params).id, await readBody(req), actor) }));
}

export async function DELETE(req: Request, { params }: Ctx) {
  return yellowBus(req, async (actor) => { await deleteItem((await params).id, actor); return { ok: true }; });
}
