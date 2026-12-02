// The only route that returns a secret: { field: "password" | "notes", copy? }.
import { readBody, yellowBus } from "@/lib/yellow-bus/access";
import { revealSecret, YellowBusError } from "@/lib/yellow-bus/data";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return yellowBus(req, async (actor) => {
    const b = await readBody(req);
    if (b.field !== "password" && b.field !== "notes") throw new YellowBusError("Which field?");
    return { value: await revealSecret((await params).id, b.field, b.copy === true, actor) };
  });
}
