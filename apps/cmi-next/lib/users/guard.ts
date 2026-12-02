// Server check for the staff account routes (see account-rules.ts).
import { requireAdmin, AuthError } from "@/lib/auth/require-admin";
import { accountChangeProblem } from "./account-rules";

export async function requireAccountManager(request: Request) {
  const ctx = await requireAdmin(request);
  assertAccountChange(ctx.staff.role_slug, null);
  return ctx;
}

export function assertAccountChange(actorRole: string, targetRole: string | null, newRole?: unknown): void {
  const problem = accountChangeProblem(actorRole, targetRole, newRole);
  if (problem) throw new AuthError(problem, 403);
}
