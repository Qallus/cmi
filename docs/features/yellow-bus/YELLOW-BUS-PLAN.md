# Yellow Bus: the owners' list of CMI tools, services and logins (Settings → Yellow Bus)

## Context
Brandon and Joe want one private place in the dashboard that lists every tool and service CMI's website and web app run on. Each entry says:
- what the tool is and why CMI uses it
- a link to its login page
- the login details: username, an encrypted password, 2FA method and an MCP connector

Jeremy maintains the list: add, edit, archive and delete. It lives as a new **Yellow Bus** tab to the right of **Credentials** in Settings (`/dashboard/settings?tab=yellow-bus`).

Example entries: **Supabase**, with login URL, username, password (Show/Hide) and MCP connector; **Hostinger VPS**, with login URL, username, password, 2FA "MS Authenticator" and MCP connector.

**What exists today**
- **Settings page:** `app/dashboard/settings/page.tsx`, open to super_admin and admin. Its tabs are defined in `settings-tabs.tsx` as an array `TABS`. Tab bodies are passed in as `panels`, and the `?tab=` query parameter selects one.
- **Credentials tab:** shows only whether each environment variable is set.
- **No encryption helpers** exist anywhere in CMI.
- **Super Admins:** six people hold the role (Brandon, Joe, Jeremy, Ben Peck and Yovana Hernandez), so access can't be by role alone.
- **Patterns to reuse:**
  - `requireAdmin` (`lib/auth/require-admin.ts`)
  - `getSupabaseAdmin`, the service-role client
  - tables with RLS on and no policies, reached only through the server (the `schedule_grid_layouts` pattern)
  - `SidePanel` for the modal, now resizable
  - `RowActionsMenu` for the ⋯ menu
  - the `Card` and `Badge` UI pieces used by the Credentials tab

**Decisions (from Jeremy)**
- **Access:** a fixed list of **Brandon, Joe and Jeremy**, stored as rows so Brandon or Joe can change it. Ben and Yovana don't see the tab, and its API returns 404 for them.
- **Passwords:** encrypted in CMI with a key kept only in Coolify. Hidden by default. Show and Copy are logged, and a shown password hides again after 30 seconds. Never exposed to Claude, Bolt, search or exports.
- **Starter list:** pre-load the tools CMI actually uses, with descriptions and login URLs. Credentials are left blank for Jeremy to fill in.
- **MCP connector:** a URL that can be copied, plus a short note.

## Design

### Data
New migration `apps/cmi-next/supabase/migrations/2026-12-01_yellow_bus.sql`, applied only after approval. RLS is on with no policies, so only the server can read or write these tables.

**`yellow_bus_items`**

| Column | Notes |
| --- | --- |
| `id` | Primary key |
| `name` | e.g. Supabase |
| `category` | e.g. Database, Hosting, Email, Phone and SMS, AI, Files, Domain and DNS, Google, Payments, Other |
| `tagline` | e.g. "Vector Database" |
| `description` | What it does and why CMI uses it |
| `login_url` | Login page |
| `username` | Plain text |
| `password_enc` | Encrypted; null when empty |
| `two_factor` | e.g. "MS Authenticator", "SMS to Brandon" |
| `mcp_url` | MCP connector URL |
| `mcp_note` | e.g. how it's connected in Claude |
| `secure_notes_enc` | Encrypted: recovery codes, API keys, account numbers |
| `owner_note` | Who holds the account |
| `sort_order` | Position in the list |
| `archived_at` | Set when archived |
| `created_by`, `updated_by`, `created_at`, `updated_at` | Bookkeeping |

**`yellow_bus_members`**
- Columns: `staff_user_id` (primary key), `added_by`, `added_at`.
- Seeded with the active accounts for Brandon Fadden, Joseph Ballard and Jeremy Waters (by id).

**`yellow_bus_audit`**
- Columns: `id`, `item_id`, `staff_user_id`, `action`, `at`, `ip`.
- Actions: view_password, copy_password, view_notes, create, update, archive, restore, delete, member_add, member_remove.
- Never stores a secret.

### Encryption (`lib/yellow-bus/crypto.ts`, pure and tested)
- AES-256-GCM using Node's built-in `node:crypto`.
- Each secret gets a fresh random 12-byte IV.
- Stored format: `v1:<iv>:<tag>:<ciphertext>`, base64.
- The key comes from the new environment variable **`YELLOW_BUS_KEY`**: 32 random bytes, base64. It is set at runtime in Coolify with Build Variable OFF, and kept in a password manager as a backup.
- Without the key, the tab still lists entries but says passwords can't be saved or shown until the key is set.
- Losing the key makes the stored passwords unreadable. The tab says this plainly.

### Server
**`lib/yellow-bus/access.ts`:** `requireYellowBus(req)` runs `requireAdmin`, then requires the role super_admin and membership in `yellow_bus_members`. Anyone else gets **404**, so the feature doesn't reveal that it exists.

**`lib/yellow-bus/data.ts`:**

| Function | What it does |
| --- | --- |
| `listItems({ archived })` | Returns entries **without secrets**: `has_password` and `has_notes` flags only |
| `createItem`, `updateItem` | Password and notes are write-only. Sending a value sets it, sending `""` clears it, leaving the field out keeps it |
| `archiveItem`, `restoreItem`, `deleteItem` | Delete is a hard delete, confirmed in the UI |
| `revealSecret(id, "password" \| "notes", action)` | Decrypts one field and writes an audit row |
| `listMembers`, `addMember`, `removeMember` | Can't remove the last member, or yourself if you're the last |
| `listAudit` | The last 200 audit events |

**Routes** under `app/api/yellow-bus/*`:
- `items`: GET, POST
- `items/[id]`: PATCH, DELETE
- `items/[id]/reveal`: POST `{ field, copy? }`
- `members`
- `audit`

All responses send `Cache-Control: no-store`. Secrets travel only in the reveal response.

**Keeping secrets out of everything else**
- No connector (`lib/mcp`) or Bolt tool for Yellow Bus.
- The tables are added to the never-read lists, so the connector's `cmi_list_records` and Bolt's entity registry can't reach them.
- Left out of `/api/search` and the All Features catalog.

### UI: Settings → Yellow Bus tab
- **Tab:** added to the right of Credentials in `settings-tabs.tsx`. The page passes the panel only for members, so non-members don't see the tab at all.
- **Panel** (`components/yellow-bus/yellow-bus-panel.tsx`):
  - Header: a short explainer ("Every tool CMI runs on, why we use it, and how to log in"), search, a category filter, a Show archived toggle, and **Add tool**.
  - The list, grouped by category. Each card shows:
    - the name and tagline
    - a short description
    - a **Login** button that opens the URL in a new tab
    - the username with a copy button
    - Password: •••••• with Show (30 s), Copy and Hide
    - a 2FA badge
    - the MCP connector with copy
    - a ⋯ menu with Edit, Archive or Restore, and Delete
  - Clicking a card opens a **details modal**, a SidePanel, with the full description and every field.
- **Edit form** (same modal):
  - all fields
  - password and secure notes as write-only fields: "Leave blank to keep the current password" plus **Clear**
  - a URL check (https only)
- **Two sections below the list:**
  - **Access**: members, with add or remove a Super Admin
  - **Activity**: the audit log, who showed or copied what and when
- If `YELLOW_BUS_KEY` is missing, a banner explains how to set it.

### Starter list (seeded by the migration, no credentials)
Built from what the code and Settings actually use. Each entry gets a one-to-two-sentence "why CMI uses it" and its login URL:

**Hosting and code**
1. **Hostinger VPS**: the server that runs CMI. Login: `https://vps.constructedmatter.com/login`. 2FA: MS Authenticator.
2. **Hostinger account (hPanel)**: the VPS plan, billing and renewals. Login: `https://hpanel.hostinger.com`.
2a. **Squarespace Domains**: the domain host for constructedmatter.com (domain renewal and DNS records such as the app, email and Resend verification). Login: `https://account.squarespace.com`.
3. **Coolify**: deploys the app from GitHub and holds the environment variables and scheduled tasks.
4. **GitHub**: the code (`Qallus/cmi`); a push to master deploys. Login: `https://github.com/login`.
5. **Cloudflare**: Turnstile spam protection and tunnels.

**Data and files**
6. **Supabase**: the database, auth and storage behind the dashboard and site. Login: `https://supabase.com/dashboard/sign-in`.
7. **Garage (S3)**: Cloud file storage, running on the CMI office computer.
7a. **CMI office computer (backup storage)**: the in-office machine that holds the backups and runs Garage. The entry records how to reach it (remote access or tunnel login), the local admin account and what's backed up, with credentials in the encrypted fields.

**Messaging**
8. **Twilio**: SMS, the office phone line, the browser dialer and A2P 10DLC registration. Login: `https://www.twilio.com/login`.
9. **Resend**: the main sender for all of CMI's outbound email (notifications, invitations, summaries). Login: `https://resend.com/login`.
9a. **SMTP backup email**: a backup mailbox. The app does not send through it; all app email goes through Resend. Records the host, port, username and encrypted password, plus the provider's login page.

**Google**
10. **Google Workspace / Admin**: company email, Drive and Calendar, plus the connector's domain-wide delegation. Login: `https://admin.google.com`.
11. **Google Cloud Console**: the CMI MCP service account and APIs. Login: `https://console.cloud.google.com`.
12. **Google Analytics / Search Console**: website traffic and search.

**Design**
13. **Figma**: brand and design files for the site and dashboard. Login: `https://www.figma.com/login`.

**AI and automation**
14. **Claude (Claude Team)**: where the team works with CMI's data through the CMI connector, plus Claude projects and chats. Login: `https://claude.ai/login`.
14a. **Anthropic Console (API)**: the API key the app uses for certificate-of-insurance and document reading. Login: `https://console.anthropic.com`.
15. **OpenAI**: Whisper transcription.
16. **Hermes / Bolt gateway**: Bolt's AI.
17. **Paperclip**: the AI agents. Login: `https://paperclip.constructedmatter.com`.
18. **Plaud**: meeting recordings.
19. **n8n**: older automations and sync.

The list is a starting point. **Add tool** covers anything else (Canva, Adaptive, QuickBooks, Slack, and so on), and anything unused can be archived or deleted.

Jeremy edits or removes any of these. URLs Jeremy didn't provide get the vendor's standard login page, for him to check.

### Bolt guide
Add a short entry to `lib/agent/dashboard-guide.ts`: "Settings → Yellow Bus: the owners' list of tools and logins (Brandon, Joe and Jeremy only). Bolt can't read it." This satisfies the CLAUDE.md rule without exposing anything.

## Files
- **New:**
  - the migration
  - `lib/yellow-bus/{crypto,access,data,seed}.ts` and `yellow-bus.test.mjs`
  - `app/api/yellow-bus/**`
  - `components/yellow-bus/{yellow-bus-panel,item-form,item-card}.tsx`
  - `docs/features/yellow-bus/YELLOW-BUS-PLAN.md`
- **Edit:**
  - `app/dashboard/settings/settings-tabs.tsx` (the tab)
  - `app/dashboard/settings/page.tsx` (member check and panel)
  - `lib/agent/dashboard-guide.ts`
  - the connector and Bolt never-read lists

## Environment variable (new)
`YELLOW_BUS_KEY`: set it in Coolify → CMI app → Environment Variables, runtime only, then redeploy. Generate it with `openssl rand -base64 32` and keep a copy in a password manager.

## Verification
- **Unit tests:**
  - encrypt and decrypt round-trip
  - tampered ciphertext fails
  - a wrong key fails
  - each encryption gets a fresh IV
  - patch semantics: keep, set or clear
  - the last member can't be removed
- **API checks:**
  - A non-member Super Admin gets 404.
  - The list response never contains `password_enc` or plaintext.
  - Reveal returns the value and writes an audit row.
  - Archive, restore and delete work.
- **Browser, local only (production build on a unique port):**
  - The tab sits to the right of Credentials.
  - Add Supabase with a test password, Show (it hides after 30 s), Copy, Edit and keep the password, Clear it, Archive, Restore, Delete.
  - The modal opens on card click.
  - The Activity log records each action.
- **Database check:** `password_enc` is ciphertext, not the plaintext.
- **Checks:** `npm run typecheck`, `npm run lint` and `npm run test` in `apps/cmi-next`.
- **Migration:** applied only after approval. Commit and push only when asked.
