// Projections types. Financial data — never send to the client portal, PMs or Bolt.
import type { MonthTotal } from "./calc";

export type ProjectionStatus = "contracted" | "preconstruction" | "likely" | "proposal" | "on_hold";
export type AllocationState = "balanced" | "under" | "over";
export type ActualsSource = "cmi_invoices" | "external";

// Job statuses included by "Add all active jobs".
export const ACTIVE_JOB_STATUSES = ["active_project", "punchlist", "pre_construction_design"];

export const PROJECTION_STATUS_META: Record<ProjectionStatus, { label: string; tone: "success" | "accent" | "info" | "warning" | "default" }> = {
  contracted:      { label: "Contracted",      tone: "success" },
  preconstruction: { label: "Preconstruction", tone: "accent" },
  likely:          { label: "Likely",          tone: "info" },
  proposal:        { label: "Proposal",        tone: "default" },
  on_hold:         { label: "On Hold",         tone: "warning" },
};

// DB row (public.projections).
export type Projection = {
  id: string;
  job_id: string | null;
  opportunity_id: string | null;
  deal_id: string | null;
  contact_id: string | null;
  name: string | null;
  client_name: string | null;
  revenue_override: number | null;
  status: ProjectionStatus | null;
  forecast_start: string | null;
  forecast_finish: string | null;
  pm_staff_id: string | null;
  super_staff_id: string | null;
  include: boolean;
  actuals_source: ActualsSource;
  actuals_reviewed_through: string | null;
  notes: string | null;
  archived_at: string | null;
  street_address: string | null;
  city: string | null;
  state: string | null;
  zip_code: string | null;
  full_address: string | null;
  latitude: number | null;
  longitude: number | null;
  created_at: string;
  updated_at: string;
};

// One resolved grid row: projection overrides merged with live source data.
export type ProjectionSource = "job" | "opportunity" | "deal" | "manual";

export type ProjectionRow = {
  id: string;
  source: ProjectionSource;
  job_id: string | null;
  opportunity_id: string | null;
  deal_id: string | null;
  links: {
    job: { id: string; label: string } | null;
    deal: { id: string; label: string; stage: string } | null;
    opportunity: { id: string; label: string; stage: string } | null;
  };
  location: { address: string | null; lat: number | null; lng: number | null; from: "job" | "deal" | "projection" | null };
  job_number: string | null;
  job_status: string | null;
  name: string;
  client_name: string | null;
  status: ProjectionStatus;
  status_overridden: boolean;
  include: boolean;
  pms: string[];
  supers: string[];
  forecast_start: string | null;
  forecast_finish: string | null;
  // Revenue (official = source value; total = override ?? official).
  official_revenue: number | null;
  total_revenue: number;
  billed_to_date: number;
  remaining: number;
  future_projected: number;
  unallocated: number;
  allocation: AllocationState;
  actuals_source: ActualsSource;
  has_actuals: boolean;
  // Billing landed in a month the forecast hasn't been reviewed against yet.
  new_actuals: boolean;
  months: Record<string, { projected: number; actual: number }>;
  window_projected: number;
  beyond: Record<string, number>;
  warnings: string[];
};

export type ProjectionSummary = {
  projected12: number;
  actual12: number;
  varianceToDate: number | null;
  remainingBacklog: number;
  contractedBacklog: number;
  potentialBacklog: number;
  beyondBacklog: number;
  activeProjects: number;
  startingSoon: number;
  endingSoon: number;
};

export type ProjectionBoard = {
  window: string[];
  currentMonth: string;
  today: string;
  rows: ProjectionRow[];
  totals: MonthTotal[];
  beyondTotals: Record<string, number>;
  summary: ProjectionSummary;
  anyActuals: boolean;
};

// Detail panel: official (source) vs forecast values, months, history.
export type ProjectionDetail = {
  row: ProjectionRow;
  currentMonth: string;
  official: {
    status: ProjectionStatus | null;
    start: string | null;
    finish: string | null;
    revenue: number | null;
    pms: string[];
    supers: string[];
  };
  overrides: {
    status: ProjectionStatus | null;
    forecast_start: string | null;
    forecast_finish: string | null;
    revenue_override: number | null;
    pm_staff_id: string | null;
    super_staff_id: string | null;
    include: boolean;
    notes: string | null;
    actuals_source: ActualsSource;
  };
  // Anticipated-only fields (a linked job supplies its own).
  name: string | null;
  client_name: string | null;
  address: { street_address: string | null; city: string | null; state: string | null; zip_code: string | null };
  // External billing entries (manual / CSV import). CMI invoice actuals are live.
  billing: { id: string; month: string; amount: number; source: string; external_ref: string | null; note: string | null; created_at: string }[];
  months: { month: string; projected: number; original: number | null; actual: number }[];
  activity: { id: string; action: string; detail: Record<string, unknown>; actor_name: string | null; created_at: string }[];
};

// A deal or Pre-Con opportunity that can become an anticipated projection.
export type PipelineCandidate = {
  kind: "deal" | "opportunity";
  id: string;
  name: string;
  client_name: string | null;
  contact_id: string | null;
  value: number;
  start: string | null;
  finish: string | null;
  status: ProjectionStatus;
  stage: string;
  pm_staff_id: string | null;
  super_staff_id: string | null;
};

export type AddableJob = {
  id: string;
  job_name: string;
  job_number: string | null;
  status: string;
  contract_price: number | null;
  projected_start_date: string | null;
  projected_completion_date: string | null;
};
