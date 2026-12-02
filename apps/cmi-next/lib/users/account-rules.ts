// Who may create or change staff accounts. Pure (tested): Admins manage
// accounts; only a Super Admin may touch, or create, a Super Admin.
export const ACCOUNT_ROLES = [
  "super_admin", "admin", "project_manager", "staff", "designer", "estimator", "superintendent",
  "subcontractor", "vendor", "client", "viewer",
];

export function canManageAccounts(role: string | null | undefined): boolean {
  return role === "super_admin" || role === "admin";
}

/** Why this account change isn't allowed, or null if it is. */
export function accountChangeProblem(actorRole: string | null | undefined, targetRole: string | null, newRole?: unknown): string | null {
  if (!canManageAccounts(actorRole)) return "Only Admins can manage user accounts.";
  if (newRole !== undefined && newRole !== null && !ACCOUNT_ROLES.includes(newRole as string)) return "That role doesn't exist.";
  if (actorRole !== "super_admin" && (targetRole === "super_admin" || newRole === "super_admin")) return "Only a Super Admin can change or create a Super Admin.";
  return null;
}
