// How a job moves between statuses while the job_lifecycle flag is on. Pure, so
// it's tested. updateJob (data.ts) applies it, so every writer follows it.
import type { JobStatus } from "./types";
import { daysBetween } from "./warranty.ts";

export const LIFECYCLE_FLAG = "job_lifecycle";

/** The board, left to right. */
export const BOARD_COLUMNS: JobStatus[] = ["pre_construction_design", "active_project", "punchlist", "closed"];
/** Statuses with their own page, so never a board column. */
const OFF_BOARD: JobStatus[] = ["on_hold", "warranty"];
/** Pre-Con owns these; a job gets there with its own action, not a status change. */
const PRECON_ONLY: JobStatus[] = ["long_lead", "not_moving_forward"];
export const CLOSED_ON_BOARD_DAYS = 30;

type BoardJob = { status: string; closed_on?: string | null };

/** On Hold and older closed jobs stay off the board. */
export function onBoard(job: BoardJob, today: string): boolean {
  if ((OFF_BOARD as string[]).includes(job.status)) return false;
  if (job.status !== "closed") return true;
  return !!job.closed_on && daysBetween(job.closed_on, today) <= CLOSED_ON_BOARD_DAYS;
}

/** The four columns, plus one for any other status a job is still in, so none disappears. */
export function boardColumns(jobs: BoardJob[], all: JobStatus[]): JobStatus[] {
  const used = new Set(jobs.map((j) => j.status));
  return [...BOARD_COLUMNS, ...all.filter((s) => used.has(s) && !BOARD_COLUMNS.includes(s) && !OFF_BOARD.includes(s))];
}

/** Statuses people can pick. The current one stays in the list so a form can show it. */
export function pickableStatuses(all: JobStatus[], current?: string | null): JobStatus[] {
  return all.filter((s) => s === current || ![...PRECON_ONLY, ...OFF_BOARD].includes(s));
}

/** Statuses a form offers: today's list while the flag is off. */
export function statusChoices(all: JobStatus[], on: boolean, current?: string | null): JobStatus[] {
  return on ? pickableStatuses(all, current) : all.filter((s) => s !== "punchlist" || s === current);
}

/** Counts for the Jobs | On Hold | Warranty tabs. */
export function jobTabCounts(jobs: BoardJob[]): { jobs: number; hold: number; warranty: number } {
  const hold = jobs.filter((j) => j.status === "on_hold").length;
  return { jobs: jobs.length - hold, hold, warranty: jobs.filter((j) => j.status === "closed" || j.status === "warranty").length };
}

export const canOverridePunch = (role: string | null | undefined) => role === "super_admin" || role === "admin";

export type MoveProblem = { code: "PUNCH_OPEN" | "USE_ACTION" | "HOLD_REASON"; message: string; open?: number; canOverride?: boolean };

/** Why this status change isn't allowed, or null when it is. */
export function moveProblem(m: {
  from: string; to: string; openPunchItems: number; role?: string | null; overridePunch?: boolean; holdReason?: string | null;
}): MoveProblem | null {
  if (m.from === m.to) return null;
  if (m.to === "warranty") return { code: "USE_ACTION", message: "Warranty starts by itself when a job is closed. Move the job to Closed." };
  if ((PRECON_ONLY as string[]).includes(m.to)) return { code: "USE_ACTION", message: "Long Lead and Not Moving Forward live in Pre-Con. Use those actions on the job's Job Info page." };
  if (m.to === "on_hold" && !m.holdReason?.trim()) return { code: "HOLD_REASON", message: "Give a reason for putting this job on hold." };
  if (m.to === "closed" && m.openPunchItems > 0) {
    const canOverride = canOverridePunch(m.role);
    if (!(m.overridePunch && canOverride)) {
      const n = m.openPunchItems;
      return { code: "PUNCH_OPEN", open: n, canOverride, message: `${n} punch item${n === 1 ? " is" : "s are"} still open. Close ${n === 1 ? "it" : "them"} before moving this job to Closed.` };
    }
  }
  return null;
}

/** The extra columns a status change sets. `heldFrom` is the job's on_hold_from before the change. */
export function moveFields(m: {
  from: string; to: string; today: string; now: string; defaultMonths: number;
  heldFrom?: string | null; holdReason?: string | null; holdUntil?: string | null;
}): Record<string, unknown> {
  if (m.from === m.to) return {};
  const out: Record<string, unknown> = {};
  // A job held while closed keeps its dates, so treat it as still coming from there.
  const origin = m.from === "on_hold" && m.heldFrom ? m.heldFrom : m.from;
  if (m.to === "on_hold") {
    return { on_hold_at: m.now, on_hold_reason: m.holdReason?.trim() || null, on_hold_until: m.holdUntil ?? null, on_hold_from: m.from };
  }
  if (m.from === "on_hold") Object.assign(out, { on_hold_at: null, on_hold_reason: null, on_hold_until: null, on_hold_from: null });
  // A job already in the old Warranty status closed some time ago: its dates are typed in, not guessed.
  if (m.to === "closed" && origin !== "closed" && origin !== "warranty") Object.assign(out, { closed_on: m.today, warranty_start_date: m.today, warranty_months: m.defaultMonths });
  if ((origin === "closed" || origin === "warranty") && m.to !== "closed" && m.to !== "warranty") Object.assign(out, { closed_on: null, warranty_start_date: null, warranty_months: null });
  return out;
}

/** Where Bring back puts a held record: where it was, or a safe default. */
export function bringBackTo(from: string | null | undefined, allowed: readonly string[], fallback: string): string {
  return from && from !== "on_hold" && allowed.includes(from) ? from : fallback;
}
