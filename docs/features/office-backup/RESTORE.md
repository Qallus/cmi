# Restoring from the office server backup

Backups live in Garage on the CMI office server, in the `CMI Backups/` folder of the `S3_BUCKET` bucket.

| What | Where |
| --- | --- |
| A Supabase file | `CMI Backups/files/<bucket>/<path>`, the same path it had in Supabase |
| A file's earlier version, from before it was replaced | `CMI Backups/replaced/<day>/<bucket>/<path>` |
| The database | `CMI Backups/database/<YYYY-MM-DD>.jsonl.gz` |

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
