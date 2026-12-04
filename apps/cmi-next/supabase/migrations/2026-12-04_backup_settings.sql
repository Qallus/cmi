-- Backup settings and live progress (Settings → Backups).
-- One settings row: when backups run (Arizona time) and what they include.
-- backup_runs gets progress columns so the page can follow a run as it goes.
-- Server-only, like the other backup tables: RLS on, no policies.

create table if not exists public.backup_settings (
  id               smallint primary key default 1 check (id = 1),
  run_hour         smallint not null default 2 check (run_hour between 0 and 23),
  -- 0 = Sunday … 6 = Saturday, Arizona time.
  days             smallint[] not null default '{0,1,2,3,4,5,6}',
  include_database boolean not null default true,
  -- Supabase storage buckets left out of the backup. Empty = everything.
  excluded_buckets text[] not null default '{}',
  updated_by       uuid,
  updated_at       timestamptz not null default now()
);
alter table public.backup_settings enable row level security;
insert into public.backup_settings (id) values (1) on conflict (id) do nothing;

alter table public.backup_runs
  add column if not exists phase        text,        -- listing | files | database | done
  add column if not exists files_total  integer,     -- files this run has to copy
  add column if not exists bytes_total  bigint,      -- their size
  add column if not exists current_path text,        -- the last file copied, as its path on the office server
  add column if not exists progress_at  timestamptz, -- last progress update
  add column if not exists started_by   text;        -- who pressed Back up now (null = schedule)
