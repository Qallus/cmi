# Nightly backup to the CMI office server: plan

Status: built 2026-12-04 behind `office_backup` (off). Decided: 2 AM, database included, alerts to Super Admins. Restore from the screen is still to come; see RESTORE.md.

## Why
Everything the website and dashboard show lives in Supabase: 698 files (675 MB) and a 42 MB database. Supabase's own backups cover the database, not the files. If a file were deleted, or the Supabase account had a problem, there'd be no second copy.

## What gets copied each night
1. **Every Supabase file**, new or changed since the last run, from all buckets: website and portfolio images, job files, business cards, trade partner documents, recordings and the rest.
2. **A copy of the database** (all tables), once a night. The last 30 nights are kept, then one a month for a year.

Copies go to Garage on the office server, in its own folder, `CMI Backups/`, apart from Cloud files. Nothing is ever deleted on the server because it was deleted in Supabase. Deleted files stay in the backup.

## How it runs
- **When:** a Coolify scheduled task at 2:00 AM Arizona time, the same way email automations run (`docs/automations/coolify-scheduled-task.md`).
- **How it reaches the server:** the app already uses this connection for Cloud files (`lib/files/s3.ts`), and Cloud already holds files there.
- **Only what's new or changed.** The first run copies everything (about 700 MB). After that, a night is usually a few MB.
- **Checked:** each copy is read back and compared with the original.
- **A record of every run:** what was copied, what failed and how long it took, shown in **Settings → Backups**. Super Admins get an alert if a run fails or doesn't run.
- **Restore:** by hand for now (RESTORE.md). Restoring from **Settings → Backups** comes later; it will never overwrite a newer file.

## What it needs
- The `S3_*` settings already in Coolify (Cloud uses them).
- No new settings: the scheduled tasks use `AUTOMATION_SECRET`, and the database copy reads through the server's existing Supabase key.
- **Disk space on the office server:** about 1 GB now, growing by about 5 GB a year at the current rate.

## Things to know
- **Sensitive files:** trade partner certificates and W-9s, and recordings, are backed up too. They're as safe as the office server is. Garage's access keys stay in Coolify.
- **If the office server is off,** the run fails, the alert goes out, and the next run catches up.
- **Google Drive (V drive):** a second copy there can follow once the Google keys are ready.
- **Not part of this:** the app's code (it's in GitHub) and the Coolify settings. Those settings are worth a separate backup.

## Order
1. Files: copy, check, the run record and failure alerts.
2. Database copy with keeping 30 nights.
3. **Settings → Backups:** history and restore.

Each step ships behind a switch (`office_backup`), off until approved.

## Decisions needed
1. Is 2:00 AM right?
2. Should the database copy be included, or files only?
3. Who gets the failure alerts: Super Admins only, or Admins too?
4. Is there enough space on the office server? About 1 GB now, plus roughly 5 GB a year.
