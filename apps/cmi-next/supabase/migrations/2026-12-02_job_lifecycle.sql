-- Jobs board cleanup: Punchlist status, On Hold pages (Jobs and Pipeline) and
-- warranty coverage on closed jobs. Everything is behind the job_lifecycle flag.
-- Safe to run more than once. No existing job or deal is changed.

alter table public.jobs drop constraint if exists jobs_status_check;
alter table public.jobs add constraint jobs_status_check check (status in (
  'draft','opportunity','active_budget','pre_construction_design','active_project','punchlist',
  'warranty','closed','long_lead','not_moving_forward','on_hold','cancelled'));

alter table public.deals drop constraint if exists deals_stage_check;
alter table public.deals add constraint deals_stage_check check (stage in (
  'new_working','contacted','qualified','opportunity','proposal','negotiation','closed_won','lost_on_hold','on_hold'));

alter table public.jobs
  add column if not exists on_hold_at timestamptz,
  add column if not exists on_hold_reason text,
  add column if not exists on_hold_until date,
  add column if not exists on_hold_from text,
  add column if not exists closed_on date,
  add column if not exists warranty_start_date date,
  add column if not exists warranty_months integer check (warranty_months between 0 and 600);

alter table public.deals
  add column if not exists on_hold_at timestamptz,
  add column if not exists on_hold_reason text,
  add column if not exists on_hold_until date,
  add column if not exists on_hold_from text;

-- Extra warranty time a customer bought.
create table if not exists public.job_warranty_extensions (
  id              uuid primary key default gen_random_uuid(),
  job_id          uuid not null references public.jobs(id) on delete cascade,
  months          integer not null check (months between 1 and 600),
  purchased_on    date,
  note            text,
  created_by      uuid references public.staff_users(id) on delete set null,
  created_by_name text,
  created_at      timestamptz not null default now()
);
create index if not exists job_warranty_extensions_job_idx on public.job_warranty_extensions (job_id);

-- One row: the length new warranties get.
create table if not exists public.warranty_settings (
  id              boolean primary key default true check (id),
  default_months  integer not null default 24 check (default_months between 1 and 600),
  updated_by      uuid references public.staff_users(id) on delete set null,
  updated_by_name text,
  updated_at      timestamptz not null default now()
);
insert into public.warranty_settings (id) values (true) on conflict (id) do nothing;

-- Server only: RLS on, no policies.
alter table public.job_warranty_extensions enable row level security;
alter table public.warranty_settings enable row level security;
revoke all on public.job_warranty_extensions, public.warranty_settings from anon, authenticated;

insert into public.feature_flags (key, enabled, description)
values ('job_lifecycle', false, 'Jobs: four-column board with Punchlist, On Hold pages for Jobs and Pipeline, and Active / Expired Warranty pages')
on conflict (key) do nothing;
