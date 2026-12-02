-- Yellow Bus: the owners' private list of tools, services and logins
-- (Settings → Yellow Bus). Plan: docs/features/yellow-bus/YELLOW-BUS-PLAN.md
--
-- Passwords and secure notes are AES-256-GCM ciphertext written by the app
-- (key: YELLOW_BUS_KEY, only in Coolify). RLS is on with no policies, so only
-- the server's service role can reach these tables; access is limited in code
-- to the Super Admins listed in yellow_bus_members.

create table if not exists public.yellow_bus_items (
  id                uuid primary key default gen_random_uuid(),
  name              text not null check (char_length(name) between 1 and 120),
  category          text not null default 'Other',
  tagline           text,
  description       text,
  login_url         text check (login_url is null or login_url ~ '^https://'),
  username          text,
  password_enc      text check (password_enc is null or password_enc like 'v1:%'),
  two_factor        text,
  mcp_url           text check (mcp_url is null or mcp_url ~ '^https://'),
  mcp_note          text,
  secure_notes_enc  text check (secure_notes_enc is null or secure_notes_enc like 'v1:%'),
  owner_note        text,
  sort_order        integer not null default 0,
  archived_at       timestamptz,
  created_by        uuid references public.staff_users(id) on delete set null,
  updated_by        uuid references public.staff_users(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- email is the sign-in address when the person was added. Access needs both the
-- staff id and this address, so editing a staff record can't hand access over.
create table if not exists public.yellow_bus_members (
  staff_user_id  uuid primary key references public.staff_users(id) on delete cascade,
  email          text not null check (email = lower(email)),
  added_by       uuid references public.staff_users(id) on delete set null,
  added_at       timestamptz not null default now()
);

-- Names are copied in so the log still reads after a tool or person is gone.
create table if not exists public.yellow_bus_audit (
  id             bigint generated always as identity primary key,
  item_id        uuid,
  item_name      text,
  staff_user_id  uuid references public.staff_users(id) on delete set null,
  staff_name     text,
  action         text not null,
  ip             text,
  at             timestamptz not null default now()
);
create index if not exists yellow_bus_audit_at_idx on public.yellow_bus_audit (at desc);

alter table public.yellow_bus_items enable row level security;
alter table public.yellow_bus_members enable row level security;
alter table public.yellow_bus_audit enable row level security;
revoke all on public.yellow_bus_items, public.yellow_bus_members, public.yellow_bus_audit from anon, authenticated;

-- Brandon Fadden, Joseph Ballard, Jeremy Waters (active accounts).
insert into public.yellow_bus_members (staff_user_id, email)
select id, lower(email) from public.staff_users
where id in ('09c7e5bb-0a0c-4360-8d14-5dcd28299879', 'b539c653-6fa2-475a-a7ad-8967a5ff3f8b', 'fa0dec42-7e0e-4495-bfd3-500cd5fa03d9')
on conflict do nothing;

-- Starter list, no credentials. Only when the list is empty, so running this
-- twice never brings back a deleted tool.
insert into public.yellow_bus_items (sort_order, category, name, tagline, description, login_url, two_factor)
select * from (values
  (10, 'Hosting and code', 'Hostinger VPS', 'App server', 'The server that runs the CMI website and dashboard.', 'https://vps.constructedmatter.com/login', 'MS Authenticator'),
  (20, 'Hosting and code', 'Hostinger account (hPanel)', 'Server plan and billing', 'Where the VPS plan, billing and renewals are managed.', 'https://hpanel.hostinger.com', null),
  (30, 'Hosting and code', 'Squarespace Domains', 'Domain host', 'Holds the constructedmatter.com domain: renewal and the DNS records that point to the app and email.', 'https://account.squarespace.com', null),
  (40, 'Hosting and code', 'Coolify', 'Deployments', 'Builds and deploys the app from GitHub. Holds the app''s environment variables and scheduled tasks.', null, null),
  (50, 'Hosting and code', 'GitHub', 'Code', 'Stores the CMI code. Pushing to the master branch deploys the site.', 'https://github.com/login', null),
  (60, 'Hosting and code', 'Cloudflare', 'Spam protection and tunnels', 'Turnstile spam protection on public forms, and tunnels to office services.', 'https://dash.cloudflare.com/login', null),
  (70, 'Data and files', 'Supabase', 'Vector Database', 'Every Supabase project is a dedicated Postgres database. CMI uses it for the database, sign-in and file storage behind the website and dashboard. 100% portable with no vendor lock-in.', 'https://supabase.com/dashboard/sign-in', null),
  (80, 'Data and files', 'Garage (S3)', 'Cloud file storage', 'Stores the files in the dashboard''s Cloud section. Runs on the CMI office computer.', null, null),
  (90, 'Data and files', 'CMI office computer', 'Backup storage', 'The in-office machine that holds CMI''s backups and runs Garage. Keep the remote access details and local admin login here.', null, null),
  (100, 'Messaging', 'Twilio', 'Phone and SMS', 'Text messages, the office phone line, the browser dialer and A2P 10DLC registration.', 'https://www.twilio.com/login', null),
  (110, 'Messaging', 'Resend', 'Email', 'Sends CMI''s outbound email: notifications, invitations and summaries.', 'https://resend.com/login', null),
  (120, 'Messaging', 'SMTP backup email', 'Backup email', 'A backup mailbox. The CMI app does not send through it; all app email goes through Resend. Keep the host and port in the secure notes.', null, null),
  (130, 'Google', 'Google Workspace Admin', 'Company email and Drive', 'Company email, Drive and Calendar, and the access the Claude connector uses to read them.', 'https://admin.google.com', null),
  (140, 'Google', 'Google Cloud Console', 'Google APIs', 'The service account and APIs behind the Google connection.', 'https://console.cloud.google.com', null),
  (150, 'Google', 'Google Analytics and Search Console', 'Website traffic', 'Website visits and how CMI shows up in Google search.', 'https://analytics.google.com', null),
  (160, 'Design', 'Figma', 'Design', 'Brand and design files for the website and dashboard.', 'https://www.figma.com/login', null),
  (170, 'AI and automation', 'Claude (Claude Team)', 'AI', 'Where the team works with CMI''s data through the CMI connector.', 'https://claude.ai/login', null),
  (180, 'AI and automation', 'Anthropic Console', 'AI API', 'The API account the app uses to read certificates of insurance and other documents.', 'https://console.anthropic.com', null),
  (190, 'AI and automation', 'OpenAI', 'Transcription', 'Turns recordings and dictation into text (Whisper).', 'https://platform.openai.com/login', null),
  (200, 'AI and automation', 'Hermes', 'Bolt''s AI gateway', 'The AI service behind Bolt, the dashboard assistant.', null, null),
  (210, 'AI and automation', 'Paperclip', 'AI agents', 'Manages CMI''s AI agents, their work and approvals.', 'https://paperclip.constructedmatter.com', null),
  (220, 'AI and automation', 'Plaud', 'Meeting recordings', 'Records and summarizes meetings.', 'https://web.plaud.ai', null),
  (230, 'AI and automation', 'n8n', 'Automations', 'Older automations and data sync.', null, null)
) as v(sort_order, category, name, tagline, description, login_url, two_factor)
where not exists (select 1 from public.yellow_bus_items);
