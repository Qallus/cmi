-- Website editor: wording and photos on the hand-built website pages. Only what
-- differs from the wording in the code is stored; each publish keeps a version.
-- Behind the site_editor flag. Server only: RLS on, no policies.

create table if not exists public.site_editor_pages (
  page            text primary key,
  draft           jsonb not null default '{}'::jsonb,
  published       jsonb not null default '{}'::jsonb,
  -- Goes up with every save, so two people can't overwrite each other.
  rev             integer not null default 1,
  preview_token   text not null default replace(gen_random_uuid()::text, '-', ''),
  updated_by      uuid references public.staff_users(id) on delete set null,
  updated_by_name text,
  updated_at      timestamptz not null default now(),
  published_by_name text,
  published_at    timestamptz
);

create table if not exists public.site_editor_versions (
  id              uuid primary key default gen_random_uuid(),
  page            text not null references public.site_editor_pages(page) on delete cascade,
  content         jsonb not null,
  note            text,
  created_by      uuid references public.staff_users(id) on delete set null,
  created_by_name text,
  created_at      timestamptz not null default now()
);
create index if not exists site_editor_versions_page_idx on public.site_editor_versions (page, created_at desc);

alter table public.site_editor_pages enable row level security;
alter table public.site_editor_versions enable row level security;
revoke all on public.site_editor_pages, public.site_editor_versions from anon, authenticated;

insert into public.feature_flags (key, enabled, description)
values ('site_editor', false, 'Website editor: change the wording and photos on the main website pages, with drafts, preview and version history (Home first)')
on conflict (key) do nothing;
