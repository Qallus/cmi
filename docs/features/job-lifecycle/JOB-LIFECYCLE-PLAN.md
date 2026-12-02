# Clean up the Jobs board: Punchlist, On Hold and Warranty

## Context
Yovana said the Jobs Kanban has too many columns. It shows all 11 job statuses, but only three have jobs: 14 Active, 2 Pre-Construction / Design and 1 Warranty.

The goal: the board shows only work in progress, and every other job has its own page where it's easy to find and bring back.

**Decisions (Jeremy)**
- **Board:** four columns: Pre-Con / Design, Active, Punchlist, Closed.
- **Punchlist:** a job can't move to Closed with open punch items. Admins can override.
- **Last item checked off:** ask the person whether to move the job. Never move it automatically.
- **On Hold:** has its own page for Jobs and another for Pipeline. Bring an item back at any time.
- **Warranty:** has its own pages, Active and Expired. It starts when a job closes and lasts two years. Customers can buy more time.
- **Warranty control:** any Super Admin can change the length and dates.

## What people will see

### 1. Jobs board
- Four columns, in the order above.
- **Closed** shows jobs closed in the last 30 days. Older ones are on the Warranty pages and in the list views.
- A live job in any other status except On Hold or Warranty shows in a temporary column at the end, so no job disappears.
- Tabs at the top of Jobs: **Jobs | On Hold | Warranty**, each with a count.
- Long Lead and Not Moving Forward are no longer choices for a job.

### 2. Punchlist
- The card shows the open item count, for example "3 of 12 open".
- Moving a job into Punchlist with no punch list offers to create one.
- Moving to Closed with open items is refused and says how many remain. An Admin or Super Admin can confirm the override, which is logged.
- When the last item is checked off: "All items are closed. Move this job to Closed?" **Closed, not Warranty**, because warranty now follows closing.
- No punch list counts as nothing open, so the move is allowed.

### 3. On Hold (Jobs and Pipeline)
- Putting an item on hold asks for a reason and an optional check-back date. It remembers the current status.
- The page has list, table and card views, search, and filters for reason, PM or owner, type and check-back date.
- **Bring back** returns the item to its old status, or one you choose.
- Pipeline's "Lost / On Hold" stage becomes two: **On Hold** and **Lost**. No live deals use it today.
- On Hold items leave the boards and active counts.

### 4. Long Lead and Not Moving Forward
Both already exist in Pre-Con. A job's menu gets two new actions:
- **Move to Long Lead:** asks for a reason, expected start date and follow-up date, then moves the job back to Pre-Con. When the job mobilizes, the existing move to Active restores the same job with its schedules and files.
- **Not moving forward:** asks for the reason, then moves it to Pre-Con as not moving forward.

### 5. Warranty
- **Active Warranty** lists closed jobs still covered, with the end date and days left. **Expired Warranty** lists the rest. A job moves between them by date, with no nightly task.
- Both have list, table and card views, search and filters. They also show open claims.
- A third group, **Needs dates**, catches closed jobs with no warranty start date.
- **Job → Warranty** replaces today's placeholder page. It shows start date, length, extensions, end date and claims.
- Super Admins can change dates and add or remove extensions. Other staff can view. Every change is logged.
- **Settings → Warranty:** the default length (24 months). Changing it affects only jobs closed afterward.
- Clients can send a claim only while covered, or when staff have allowed it for that job. Today this depends on the Warranty status.
- Reopening a closed job removes it from the Warranty pages. Closing it again starts a new warranty, with the old dates kept in the log.

## How it's built

**Migration:** `supabase/migrations/2026-12-02_job_lifecycle.sql`, applied only after approval.
- `jobs.status` allows `punchlist`. Old values stay valid.
- `deals.stage` allows `on_hold`. `lost_on_hold` keeps its stored name but is labeled Lost.
- `jobs` and `deals` get `on_hold_at`, `on_hold_reason`, `on_hold_until`, `on_hold_from`.
- `jobs` gets `closed_on`, `warranty_start_date`, `warranty_months`.
- New tables `job_warranty_extensions` and `warranty_settings`, with RLS on and server-only access.
- Feature flag `job_lifecycle`, off.

**Rules live on the server**, so drag and drop, bulk edits, Bolt and Claude all follow them:
- `updateJob` in `lib/jobs/data.ts` is the shared path for job status changes: the punch check, closing date, warranty start and On Hold fields go here. Callers pass the person's role for the override.
- Warranty fields are refused there. They change only through a Super Admin route.
- Deal stage rules go in `lib/deals/data.ts` and `stages.ts`.
- New pure, tested files: `lib/jobs/lifecycle.ts` and `lib/jobs/warranty.ts` (end date and coverage).

**Reuse:** `moveJobBackToPrecon` (`lib/handoff/move.ts`), `transitionStage` (Pre-Con), `lib/punch/data.ts`, the `warranty_requests` table and its routes, and the views in `jobs-list-client.tsx`.

**Other places that read statuses:** add `punchlist`, keep it counted as active work, and treat `on_hold` deals as not open.
- `lib/jobs/{status,types,reporting}.ts`
- `lib/projections/{types,calc,data}.ts`
- `lib/reporting/data.ts` (Warranty section uses covered jobs)
- `lib/agent/entities.ts`, `lib/mcp/*`, `lib/records-io/*`, `lib/client-portal/permissions.ts`
- `lib/agent/dashboard-guide.ts` (required)

**New pages:** `app/dashboard/jobs/on-hold`, `app/dashboard/jobs/warranty`, `app/dashboard/pipeline/on-hold`, `app/dashboard/jobs/[jobId]/warranty`, and a Settings tab.

## Build order
1. Migration file, rules and tests.
2. Board and Punchlist.
3. On Hold for Jobs, then Pipeline, plus the Long Lead and Not Moving Forward actions.
4. Warranty pages, settings and client portal.
5. Bolt guide and full checks.

## Still needed from the team (won't hold up the build)
- **Olson Casita**, the one job in Warranty: its closing date. It stays visible under Needs dates until then; no data is changed without a yes.
- **Who keeps the board current?** Today Admins and Project Managers can move jobs; Superintendents can't. I'll leave that as is.
- **Which active jobs are really Long Lead?** Staff can move them with the new action.
- **Dead jobs to archive:** none found in Not Moving Forward.

## How it will be checked
- **Tests:** punch block and override, hold and bring back, warranty end dates (leap years, extensions, last day), Active versus Expired, only Super Admins edit.
- **Browser** (production build on its own port, flag on for the test): use a ZZ Test job to run Active → Punchlist → blocked → items closed → Closed → Active Warranty → Expired, plus hold and bring back for a job and a deal. No real clients on the test job, so nothing is sent.
- **Flag off:** the board works as it does today.
- `npm run typecheck`, `npm run lint`, `npm run test`.
- Commit and push only when asked.
