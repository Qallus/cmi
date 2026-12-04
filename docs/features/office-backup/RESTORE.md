# Restoring from the office server backup

Backups live in Garage on the CMI office server, in the `CMI Backups/` folder of the `S3_BUCKET` bucket.

| What | Where |
| --- | --- |
| A Supabase file | `CMI Backups/files/<bucket>/<path>`, the same path it had in Supabase |
| A file's earlier version, from before it was replaced | `CMI Backups/replaced/<day>/<bucket>/<path>` |
| The database | `CMI Backups/database/<YYYY-MM-DD>.jsonl.gz` |

## Looking at the backups
Garage keeps everything in its own format, split into blocks in its data folder (for example `/var/lib/garage/data`). You can't browse the backups as normal files in the server's folders. Open them through Garage's S3 access instead:

1. Install an S3 app on a computer that can reach the server, such as Cyberduck or WinSCP.
2. Add a connection: S3, server = the `S3_ENDPOINT` from Coolify (Garage listens on port 3900), access key = `S3_ACCESS_KEY_ID`, secret = `S3_SECRET_ACCESS_KEY`, region `garage`, path-style on.
3. Open the `S3_BUCKET` bucket, then the `CMI Backups` folder. You'll see `files`, `replaced` and `database`.
4. Download what you need. Downloading changes nothing in the backup.

On the server itself, the Garage command line also lists them: `garage bucket info <bucket>` shows the totals. Settings → Backups in the dashboard, or asking Claude or Bolt for the backup status, shows the last run without opening anything.

## Put one file back
1. Download it from Garage, for example with the Garage web UI, or `aws s3 cp` using the `S3_*` settings.
2. Upload it to the same bucket and path in Supabase (Storage).

The `backup_files` table lists every file, its path on the office server and its SHA-256, so you can check the copy.

## The database copy
The file is gzipped, with one JSON object per line:
- **Line 1** says when it was made.
- **Every other line** is `{"table": "<name>", "row": { ... }}`: one table row.
- **`auth.users` lines** list the sign-in accounts (no passwords). People reset their password after a full restore.

The table structure comes from `apps/cmi-next/supabase/migrations`. To restore:
1. Create the tables in an empty Supabase project.
2. Insert the rows table by table, with triggers switched off while loading.

Ask Claude Code to write the load script for the tables you need. Restore into a new project first, never over the live one.
