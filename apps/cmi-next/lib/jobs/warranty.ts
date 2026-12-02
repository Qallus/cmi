// Warranty coverage on closed jobs. Pure, so it's tested. Dates are YYYY-MM-DD.
// Coverage runs from the start date through the end date, inclusive.

export const DEFAULT_WARRANTY_MONTHS = 24;
export type WarrantyState = "active" | "expired" | "needs_dates";
export type Coverage = { state: WarrantyState; ends: string | null; daysLeft: number | null; months: number };

/** Add months; a day the month doesn't have becomes its last day (Feb 29 + 12 → Feb 28). */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  const year = Math.floor(total / 12), month = total % 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Today in Arizona, where the jobs are. */
export function arizonaToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Phoenix", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Jobs that belong on the Warranty pages (warranty = the old status, kept for older jobs). */
export function hasWarranty(status: string | null | undefined): boolean {
  return status === "closed" || status === "warranty";
}

export function coverage(
  job: { warranty_start_date?: string | null; warranty_months?: number | null },
  extensionMonths: number,
  today: string,
): Coverage {
  const months = (job.warranty_months ?? 0) + extensionMonths;
  if (!job.warranty_start_date || job.warranty_months == null) return { state: "needs_dates", ends: null, daysLeft: null, months };
  const ends = addMonths(job.warranty_start_date, months);
  const daysLeft = daysBetween(today, ends);
  return { state: daysLeft >= 0 ? "active" : "expired", ends, daysLeft, months };
}

/** Only Super Admins change warranty dates, lengths and extensions. */
export const canEditWarranty = (role: string | null | undefined) => role === "super_admin";

export function cleanMonths(v: unknown, min = 1): number | null {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= 600 ? n : null;
}

export function cleanDate(v: unknown): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const t = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === v ? v : null;
}
