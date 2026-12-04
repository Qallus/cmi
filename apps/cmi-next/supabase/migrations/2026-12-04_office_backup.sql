-- Nightly backup to the CMI office server (Garage): every Supabase file plus a
-- copy of the database. Behind the office_backup flag.
-- Plan: docs/features/office-backup/NIGHTLY-BACKUP-PLAN.md

create table if not exists public.backup_runs (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null default 'nightly' check (kind in ('nightly', 'manual', 'test')),
  status       text not null default 'running' check (status in ('running', 'ok', 'partial', 'failed')),
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  files_seen   integer not null default 0,
  files_copied integer not null default 0,
  bytes_copied bigint not null default 0,
  db_key       text,
  db_bytes     bigint,
  db_tables    integer,
  failures     jsonb not null default '[]'::jsonb,
  error        text
);
create index if not exists backup_runs_started_idx on public.backup_runs (started_at desc);

-- What's on the office server, so each night copies only new or changed files.
create table if not exists public.backup_files (
  bucket       text not null,
  name         text not null,
  backup_key   text not null,
  updated_at   timestamptz,
  size         bigint,
  sha256       text not null,
  backed_up_at timestamptz not null default now(),
  primary key (bucket, name)
);

alter table public.backup_runs enable row level security;
alter table public.backup_files enable row level security;
revoke all on public.backup_runs, public.backup_files from anon, authenticated;

-- Read-only helpers for the backup job. Only the server (service role) can call them.
create or replace function public.backup_storage_objects()
returns table (bucket text, name text, updated_at timestamptz, size bigint, mimetype text)
language sql stable security definer set search_path = '' as $$
  select o.bucket_id, o.name, coalesce(o.updated_at, o.created_at), (o.metadata->>'size')::bigint, o.metadata->>'mimetype'
  from storage.objects o where o.name is not null and o.name not like '%/.emptyFolderPlaceholder'
  order by o.bucket_id, o.name
$$;

create or replace function public.backup_table_names()
returns table (name text)
language sql stable security definer set search_path = '' as $$
  select tablename::text from pg_catalog.pg_tables where schemaname = 'public' order by 1
$$;

create or replace function public.backup_table_page(t text, off integer, lim integer)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare out jsonb;
begin
  if not exists (select 1 from pg_catalog.pg_tables where schemaname = 'public' and tablename = t) then
    raise exception 'unknown table %', t;
  end if;
  execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from (select * from public.%I order by ctid offset %s limit %s) x', t, greatest(off, 0), least(greatest(lim, 1), 5000))
    into out;
  return out;
end $$;

revoke all on function public.backup_storage_objects(), public.backup_table_names(), public.backup_table_page(text, integer, integer) from public, anon, authenticated;
grant execute on function public.backup_storage_objects(), public.backup_table_names(), public.backup_table_page(text, integer, integer) to service_role;

insert into public.feature_flags (key, enabled, description)
values ('office_backup', false, 'Nightly backup of every Supabase file and the database to the CMI office server, with alerts to Super Admins')
on conflict (key) do nothing;
