// Records whose saves carry rules (numbering, duplicate checks, notices…). The
// generic create/update in registry.ts goes through these instead of writing the
// row itself. Used by Bolt and by Claude's generic record tools. Server only.
import type { StaffContext } from "./types";

type Row = Record<string, unknown>;
type Saved = Row | null;

export async function createByRules(entity: string, row: Row, ctx: StaffContext): Promise<Saved> {
  const actor = { id: ctx.id, name: ctx.displayName };
  const jobId = () => {
    if (!row.job_id) throw new Error("Which job? Give job_id.");
    return String(row.job_id);
  };
  const rest = () => Object.fromEntries(Object.entries(row).filter(([k]) => k !== "job_id" && k !== "updated_at"));
  switch (entity) {
    case "contact": return (await import("@/lib/contacts/data")).createContact(row as never) as unknown as Promise<Row>;
    case "job": return (await import("@/lib/jobs/data")).createJob(row as never, actor) as unknown as Promise<Row>;
    case "opportunity": return (await import("@/lib/pipeline/data")).createOpportunity(row as never, actor) as unknown as Promise<Row>;
    case "change_order": return (await import("@/lib/change-orders/data")).createChangeOrder(jobId(), rest() as never, ctx.displayName, ctx.id) as unknown as Promise<Row>;
    case "daily_log": return (await import("@/lib/daily-logs/data")).createDailyLog(jobId(), rest() as never, ctx.displayName) as unknown as Promise<Row>;
    case "invoice": {
      // An amount with no line items becomes one line, so the total is kept.
      const { createInvoice } = await import("@/lib/invoices/data");
      const { amount, ...draft } = rest();
      const items = Number(amount) ? [{ description: String(row.title ?? "Invoice"), quantity: 1, unit_price: Number(amount) }] : [];
      return createInvoice(jobId(), draft as never, items as never, ctx.displayName) as unknown as Promise<Row>;
    }
    default: return null;
  }
}

export async function updateByRules(entity: string, id: string, row: Row, ctx: StaffContext): Promise<Saved> {
  const actor = { id: ctx.id, name: ctx.displayName };
  switch (entity) {
    case "job": return (await import("@/lib/jobs/data")).updateJob(id, row as never, actor, { role: ctx.role }) as unknown as Promise<Row>;
    case "opportunity": {
      // A stage change has its own rules and history.
      const { stage, ...rest } = row;
      const p = await import("@/lib/pipeline/data");
      if (stage !== undefined) {
        const cur = await p.getOpportunity(id);
        if (cur && cur.stage !== stage) {
          const moved = await p.transitionStage(id, stage as never, rest as never, actor, "Changed by AI", { canReopen: ["super_admin", "admin"].includes(ctx.role) });
          return moved as unknown as Row;
        }
      }
      return p.updateOpportunity(id, rest as never, actor) as unknown as Promise<Row>;
    }
    case "change_order": return (await import("@/lib/change-orders/data")).updateChangeOrder(id, row as never, { id: ctx.id }) as unknown as Promise<Row>;
    case "daily_log": return (await import("@/lib/daily-logs/data")).updateDailyLog(id, row as never) as unknown as Promise<Row>;
    case "invoice": return (await import("@/lib/invoices/data")).updateInvoice(id, row as never) as unknown as Promise<Row>;
    default: return null;
  }
}
