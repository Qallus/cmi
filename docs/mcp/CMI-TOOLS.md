# CMI tools for Claude and Bolt

Every tool the CMI connector offers. What each person sees depends on their role and which features are on.

- **read** looks something up. **write** makes a change at once and logs it. **high** shows a preview first and needs a yes.
- Bolt uses the `cmi_` tools too (`find_cmi_tool`, `use_cmi_tool`), for people whose Claude access is on. High ones need a Confirm tap. Bolt does not get the Google tools.
- Never through AI: Yellow Bus, sign-in and passwords, AI access settings.
- Not editable by any tool yet: the website pages in code (About, Services, menu; Home's layout). See `docs/features/website-editor/WEBSITE-EDITOR-PLAN.md`.
- Site Content tools (landing pages, blog, portfolio, team profiles, website wording) show only for Jeremy, Brandon and Joe.

A test (`lib/mcp/tools-content.test.mjs`) fails if a tool is missing here.

## Job team and client portal

| Tool | What it does | Risk |
| --- | --- | --- |
| `cmi_selection_comments` | Selection comments | read |
| `cmi_selection_comment_reply` | Reply to a client on a selection | high |
| `cmi_selection_comment_handled` | Mark a client comment handled | write |
| `cmi_job_client_activity` | Client activity on a job | read |
| `cmi_job_team` | Job team and clients | read |
| `cmi_job_team_save` | Add or update someone on a job | write |
| `cmi_job_team_remove` | Remove someone from a job | high |
| `cmi_job_portal_settings` | Client portal settings | high |
| `cmi_job_client_invite` | Invite a client to the portal | high |
| `cmi_job_files_share` | Share job files with the client | high |
| `cmi_job_files` | Job files | read |
| `cmi_job_photos` | Job photos | read |
| `cmi_job_photos_update` | Tag job photos | write |
| `cmi_job_photos_share` | Share job photos with the client | high |

## Messages, more

| Tool | What it does | Risk |
| --- | --- | --- |
| `cmi_field_reports` | Field Reports (day logs) | read |
| `cmi_field_report_update` | Edit a Field Report | write |
| `cmi_field_report_submit` | Submit or reopen a Field Report | write |
| `cmi_daily_log_edit` | Move or edit a daily log entry | write |
| `cmi_exec_summary_draft` | Draft an executive summary | read |
| `cmi_exec_summary_recipients` | Executive summary recipients and history | read |
| `cmi_exec_summary_send` | Send an executive summary | high |
| `cmi_dm_threads` | Your direct messages | read |
| `cmi_dm_people` | People you can message | read |
| `cmi_dm_send` | Send a direct message | high |
| `cmi_notifications` | Your notifications (the bell) | write |
| `cmi_broadcasts` | Broadcast notifications | read |
| `cmi_broadcast_send` | Send a broadcast | high |
| `cmi_briefing` | Morning briefing settings | write |
| `cmi_briefing_send_now` | Send the morning briefing now | high |
| `cmi_consent_summary` | Messaging consent | read |
| `cmi_consent_apply` | Record an opt-in or opt-out | high |
| `cmi_warranty_requests` | Warranty requests | read |
| `cmi_warranty_update` | Update a warranty request | write |

## Messages

| Tool | What it does | Risk |
| --- | --- | --- |
| `cmi_message_check` | Can I message this person? | read |
| `cmi_messages_list` | Message history | read |
| `cmi_email_send` | Send an email | high |
| `cmi_sms_send` | Send a text message | high |
| `cmi_email_templates_list` | Email templates | read |
| `cmi_email_template_get` | Read an email template | read |
| `cmi_email_send_template` | Send an email template | high |
| `cmi_bookings_list` | Bookings / appointments | read |
| `cmi_booking_availability` | Open booking times | read |
| `cmi_booking_create` | Book an appointment | high |
| `cmi_booking_update` | Update a booking | write |
| `cmi_booking_cancel` | Cancel a booking | high |

## Business cards, booking, images

| Tool | What it does | Risk |
| --- | --- | --- |
| `cmi_business_card_save` | Add, change or publish a business card | high |
| `cmi_business_card_lead_delete` | Delete a business card lead | high |
| `cmi_booking_setup` | Booking setup | read |
| `cmi_booking_setup_save` | Change booking setup | high |
| `cmi_event_page_save` | Add, change or delete a registration event page | high |
| `cmi_image_upload` | Upload an image | write |
| `cmi_workspace_manage` | Delete or restore a Workspace document | write |
| `cmi_portfolio_reorder` | Reorder the portfolio | high |

## Contacts, deals, jobs, commitments, knowledge, meetings

| Tool | What it does | Risk |
| --- | --- | --- |
| `cmi_contacts_search` | Find contacts | read |
| `cmi_contacts_get` | Contact with history | read |
| `cmi_contacts_create` | Add a contact | write |
| `cmi_contacts_update` | Update a contact | write |
| `cmi_contacts_merge` | Merge duplicate contacts | high |
| `cmi_companies_search` | Find companies | read |
| `cmi_companies_get` | Company profile | read |
| `cmi_companies_update` | Update a company | write |
| `cmi_deal_get` | Deal in full | read |
| `cmi_deal_create` | Create a deal | write |
| `cmi_deal_update` | Update a deal | write |
| `cmi_deal_move_stage` | Move a deal to a stage | write |
| `cmi_deal_close_won` | Mark a deal won (starts Pre-Con) | high |
| `cmi_deal_archive` | Archive a deal | high |
| `cmi_deal_task_create` | Add a deal task | write |
| `cmi_deal_task_update` | Update or complete a deal task | write |
| `cmi_deal_log_activity` | Log a call, meeting or note | write |
| `cmi_precon_move_stage` | Move a Pre-Con opportunity | write |
| `cmi_pipeline_review` | Pipeline review | read |
| `cmi_job_note_create` | Add a job note | write |
| `cmi_daily_log_create` | Write a daily log | write |
| `cmi_daily_log_update` | Edit a daily log | write |
| `cmi_action_item_create` | Add a client action item | write |
| `cmi_action_item_update` | Update or complete an action item | write |
| `cmi_job_update_post` | Post a client update | high |
| `cmi_commitments_list` | Commitments (promises & follow-ups) | read |
| `cmi_commitments_get` | One commitment | read |
| `cmi_commitments_create` | Record a commitment | write |
| `cmi_commitments_update` | Change a commitment | write |
| `cmi_commitments_resolve` | Mark a commitment done | write |
| `cmi_commitments_dismiss` | Dismiss a commitment | write |
| `cmi_commitments_suggest` | Source text for suggesting commitments | read |
| `cmi_knowledge_list` | Knowledge base documents | read |
| `cmi_knowledge_get` | Read a knowledge document | read |
| `cmi_knowledge_create_draft` | Draft a knowledge document | write |
| `cmi_knowledge_update_draft` | Edit a draft knowledge document | write |
| `cmi_knowledge_approve` | Approve a knowledge draft | high |
| `cmi_knowledge_archive` | Archive a knowledge document | high |
| `cmi_list_meetings` | Meetings (Recording Studio) | read |
| `cmi_get_meeting` | One meeting | read |
| `cmi_meeting_save_notes` | Save meeting notes | write |
| `cmi_meeting_link` | Link a meeting | write |
| `cmi_create_record` | Create a CMI record | write |
| `cmi_update_record` | Update a CMI record | write |

## Interviews, canvas, cards, invoices and more

| Tool | What it does | Risk |
| --- | --- | --- |
| `cmi_interviews` | Interviews | read |
| `cmi_interview_create` | Start an interview | write |
| `cmi_interview_update` | Record interview answers or finish it | write |
| `cmi_canvas_briefs` | Canvas briefs | read |
| `cmi_canvas_update` | Update a canvas brief | write |
| `cmi_canvas_comment` | Comment on a canvas brief | high |
| `cmi_business_cards` | Business cards and their leads | read |
| `cmi_business_card_lead_status` | Update a business card lead | write |
| `cmi_report_edit` | Edit a meeting report | write |
| `cmi_punch_list_update` | Rename or archive a punch list | write |
| `cmi_punch_list_share` | Show a punch list to the client | high |
| `cmi_punch_delete` | Delete a punch list or item | high |
| `cmi_trade_partner_followup_drafts` | Trade partner follow-up drafts | read |
| `cmi_trade_partner_followup_send` | Send a trade partner follow-up | high |
| `cmi_duplicates` | Possible duplicate contacts or companies | read |
| `cmi_companies_merge` | Merge two companies | high |
| `cmi_cloud_folders` | Cloud folders | write |
| `cmi_prints` | Prints and flyers | read |
| `cmi_invoices` | Job invoices | read |
| `cmi_invoice_create` | Create an invoice | write |
| `cmi_invoice_send` | Email an invoice to the client | high |
| `cmi_job_portal_messages` | Client portal messages | read |
| `cmi_job_portal_message_send` | Message the client in the portal | high |
| `cmi_job_notes` | Job notes | write |
| `cmi_commitments_reopen` | Reopen a commitment | write |
| `cmi_overview` | Dashboard overview | read |
| `cmi_client_engagement` | Client engagement | read |
| `cmi_feature_flags` | Feature flags | read |
| `cmi_feature_flag_set` | Turn a feature on or off | high |
| `cmi_sidebar_navigation` | Sidebar navigation | write |

## Overview

| Tool | What it does | Risk |
| --- | --- | --- |
| `cmi_whats_new_draft` | Draft a What's New entry | write |
| `cmi_dashboard_cards` | List Overview cards | read |
| `cmi_dashboard_add_card` | Add a card to my Overview | write |

## Event invitations

| Tool | What it does | Risk |
| --- | --- | --- |
| `cmi_events_list` | List event invitations | read |
| `cmi_event_get` | Get an event invitation | read |
| `cmi_event_themes` | List invitation themes | read |
| `cmi_event_create` | Create an event invitation (draft) | write |
| `cmi_event_update` | Update an event invitation | write |
| `cmi_event_guests_add` | Add guests to an event | write |
| `cmi_event_rsvps` | Event RSVPs | read |
| `cmi_event_rsvp_set` | Record an RSVP for a guest | write |
| `cmi_event_publish` | Publish or unpublish an invitation | high |
| `cmi_event_export_html` | Export an invitation as HTML | read |

## Reports, projections, change orders, quotes

| Tool | What it does | Risk |
| --- | --- | --- |
| `cmi_reports_list` | Weekly workload reports | read |
| `cmi_report_get` | Read a workload report | read |
| `cmi_report_create` | Start this week's report | write |
| `cmi_report_item_update` | Update a report item | write |
| `cmi_report_action` | Add or close a report action item | write |
| `cmi_report_open_actions` | Open report action items | read |
| `cmi_projection_get` | One projection in detail | read |
| `cmi_projection_update` | Change a projection | high |
| `cmi_projection_set_month` | Set a month's projected revenue | high |
| `cmi_change_orders_list` | A job's change orders | read |
| `cmi_change_order_create` | Create a change order | write |
| `cmi_change_order_update` | Update a change order | write |
| `cmi_change_order_delete` | Delete a change order | high |
| `cmi_quotes_list` | Quote requests | read |
| `cmi_quote_update` | Update a quote request | write |

## Moving projects, creating jobs

| Tool | What it does | Risk |
| --- | --- | --- |
| `cmi_project_home` | Where a project lives now | read |
| `cmi_job_move_back` | Move a Job back to Pre-Con | high |
| `cmi_precon_move_back` | Move a Pre-Con project back to the Pipeline | high |
| `cmi_pins` | Pinned projects | read |
| `cmi_pin` | Pin a project to another board | write |
| `cmi_unpin` | Unpin a project | write |
| `cmi_job_create` | Create a job | write |
| `cmi_job_templates` | Job templates | read |
| `cmi_job_from_precon` | Move a Pre-Con project to Jobs | write |
| `cmi_deal_contacts` | Deal contacts | read |
| `cmi_deal_contact_save` | Add or update a person on a deal | write |
| `cmi_deal_contact_remove` | Take a person off a deal | write |
| `cmi_deal_checklist` | Deal checklist | write |
| `cmi_deal_rename` | Rename or renumber a deal | write |
| `cmi_deal_duplicate` | Duplicate a deal | write |
| `cmi_list_archived_deals` | Find archived deals | read |
| `cmi_deal_unarchive` | Restore an archived deal | write |
| `cmi_add_to_pipeline` | Add a contact, quote or form submission to the Pipeline | write |
| `cmi_submission_convert` | Convert a website form submission | write |
| `cmi_quote_create` | Create a quote request / lead | write |

## Inspections

| Tool | What it does | Risk |
| --- | --- | --- |
| `cmi_inspection_jurisdictions` | Inspection jurisdictions | read |
| `cmi_inspection_jurisdiction_save` | Add or edit an inspection jurisdiction | write |
| `cmi_inspection_settings` | Who can update inspection status | read |
| `cmi_inspection_settings_update` | Change who can update inspection status | write |
| `cmi_job_inspection_profile` | A job's inspection profile | write |
| `cmi_job_inspections` | A job's inspection milestones | read |
| `cmi_inspection_status_update` | Update an inspection's status | write |
| `cmi_inspection_permit_check` | Check a schedule's inspections against the permit | write |

## Punchlist, On Hold, warranty; team, invoices, news

| Tool | What it does | Risk |
| --- | --- | --- |
| `cmi_jobs_board` | Jobs board, on hold | read |
| `cmi_job_status_move` | Move a job's status | write |
| `cmi_job_close_override` | Close a job with open punch items | high |
| `cmi_job_hold` | Put a job on hold or bring it back | write |
| `cmi_job_park` | Move a job to Long Lead or Not Moving Forward | high |
| `cmi_deal_hold` | Put a deal on hold or bring it back | write |
| `cmi_warranty` | Warranties | read |
| `cmi_warranty_coverage_update` | Change a warranty | high |
| `cmi_warranty_default` | Change the standard warranty length | high |
| `cmi_team_member_save` | Add or change a team profile | high |
| `cmi_whats_new_update` | Change, publish or delete a What's New entry | high |
| `cmi_invoice_update` | Change an invoice | high |
| `cmi_report_delete` | Delete a weekly report | high |
| `cmi_projection_manage` | Add or remove a projection | high |
| `cmi_event_guest_remove` | Remove an event guest | high |
| `cmi_job_type_create` | Add a job type or group | write |

## Schedules, punch lists, files, Workspace, trade partners

| Tool | What it does | Risk |
| --- | --- | --- |
| `cmi_schedule_help` | How Schedules work | read |
| `cmi_schedules_list` | A job's schedules | read |
| `cmi_schedule_items` | Schedule tasks and milestones | read |
| `cmi_schedule_item_update` | Update a schedule task | write |
| `cmi_schedule_item_create` | Add a schedule task | write |
| `cmi_schedule_templates` | Schedule templates | read |
| `cmi_schedule_create` | Create a schedule | write |
| `cmi_schedule_apply_template` | Add a template to a schedule | write |
| `cmi_schedule_apply_package` | Add a schedule package | write |
| `cmi_schedule_shift` | Shift a schedule's dates | write |
| `cmi_schedule_critical_path` | Critical path and float | read |
| `cmi_schedule_what_if` | What-if on a schedule | read |
| `cmi_schedule_recalc` | Recalculate a schedule | write |
| `cmi_schedule_link` | Link two schedule tasks | write |
| `cmi_schedule_update` | Update a schedule | write |
| `cmi_schedule_find_record` | Find a record for scheduling | read |
| `cmi_schedule_item_link` | Link a schedule task to a record | write |
| `cmi_punch_lists` | Punch lists | read |
| `cmi_punch_list_create` | Create a punch list | write |
| `cmi_punch_items_add` | Add punch items | write |
| `cmi_punch_item_update` | Update or check off a punch item | write |
| `cmi_files_search` | Find files in Cloud | read |
| `cmi_file_read` | Read a Cloud file | read |
| `cmi_file_link` | Download link for a Cloud file | read |
| `cmi_file_save_text` | Save a text file to Cloud | write |
| `cmi_file_rename_move` | Rename or move a Cloud file | write |
| `cmi_file_trash` | Move a Cloud file to the trash | high |
| `cmi_workspace_search` | Search Workspace documents | read |
| `cmi_workspace_get` | Read a Workspace document | read |
| `cmi_workspace_create` | Create a Workspace document | write |
| `cmi_workspace_update` | Edit a Workspace document | write |
| `cmi_trade_partners_search` | Find trade partners | read |
| `cmi_trade_partner_application` | A trade partner's application | read |
| `cmi_trade_partner_compliance` | Compliance worklist | read |
| `cmi_trade_partner_document_review` | Verify or reject a partner document | write |
| `cmi_trade_partner_decide` | Approve or decline an application | high |
| `cmi_trade_partner_requalify` | Send requalification | high |
| `cmi_trade_partner_add` | Add a trade partner | write |
| `cmi_trade_partner_invite` | Invite a trade partner to apply | high |

## Schedules, more

| Tool | What it does | Risk |
| --- | --- | --- |
| `cmi_schedule_phase_save` | Add or change a schedule phase | write |
| `cmi_schedule_phase_delete` | Delete a schedule phase | high |
| `cmi_schedule_item_delete` | Delete a schedule task | high |
| `cmi_schedule_link_delete` | Delete a link between tasks | high |
| `cmi_schedule_renumber` | Renumber activity IDs by 10s | write |
| `cmi_schedule_grid_apply` | Bulk edit a schedule (grid) | write |
| `cmi_schedule_baselines` | Schedule baselines | write |
| `cmi_schedule_weekly_update` | Weekly schedule update | write |
| `cmi_schedule_lookahead` | Three-week lookahead | read |
| `cmi_schedule_health` | Schedule health | read |
| `cmi_schedule_activity` | Schedule history | read |
| `cmi_schedule_calendar` | Work calendar | write |
| `cmi_schedule_mode` | Scheduling mode | write |
| `cmi_schedule_resources` | Resources (people and trades) | read |
| `cmi_schedule_assign` | Assign tasks | write |
| `cmi_schedule_participants` | Schedule participants | write |
| `cmi_schedule_inspections_add` | Add inspections to a schedule | write |
| `cmi_schedule_archive` | Archive or delete a schedule | high |

## Selections

| Tool | What it does | Risk |
| --- | --- | --- |
| `cmi_selections_list` | A job's selections | read |
| `cmi_selection_get` | One selection in full | read |
| `cmi_selection_create` | Add a selection | write |
| `cmi_selection_update` | Update a selection | write |
| `cmi_selection_duplicate` | Duplicate a selection | write |
| `cmi_selection_attach` | Reuse selections on a job | write |
| `cmi_selection_send_for_approval` | Send selections to the client for approval | high |

## Website: landing pages, blog, portfolio

| Tool | What it does | Risk |
| --- | --- | --- |
| `cmi_site_pages_list` | Website landing pages | read |
| `cmi_site_page_get` | Read a landing page | read |
| `cmi_site_page_create` | Create a landing page (draft) | write |
| `cmi_site_page_update` | Edit a landing page draft | write |
| `cmi_site_page_preview` | Preview link for a landing page | read |
| `cmi_site_page_publish` | Publish a landing page | high |
| `cmi_site_page_unpublish` | Take a landing page offline | high |
| `cmi_site_page_restore` | Roll a landing page back | high |
| `cmi_site_page_delete` | Delete a landing page | high |

## System, confirm and trash

| Tool | What it does | Risk |
| --- | --- | --- |
| `cmi_whoami` | Who am I in CMI | read |
| `cmi_how_to` | How to do something in the dashboard | read |
| `cmi_search_tools` | Find a CMI tool | read |
| `cmi_confirm` | Confirm a previewed action | write |
| `cmi_cancel` | Cancel a previewed action | read |
| `cmi_pending_actions_list` | My actions waiting for confirmation | read |
| `cmi_delete_record` | Move a record to the trash | high |
| `cmi_trash_list` | What's in the trash | read |
| `cmi_restore` | Restore from the trash | write |
| `cmi_audit_recent` | Recent AI activity | read |

## Finding and reading

| Tool | What it does | Risk |
| --- | --- | --- |
| `cmi_list_entities` | List CMI record types | read |
| `cmi_describe_entity` | Describe a record type | read |
| `cmi_list_records` | Search CMI records | read |
| `cmi_get_record` | Get one CMI record | read |
| `cmi_count_records` | Count CMI records | read |
| `cmi_get_project` | Job overview | read |
| `cmi_list_projects` | List jobs | read |
| `cmi_list_pipeline` | Sales pipeline | read |
| `cmi_get_projections` | Revenue projections | read |
| `cmi_list_files` | Job files | read |
| `cmi_list_tasks_due` | My tasks and meetings | read |
| `cmi_team_directory` | Team directory | read |
| `cmi_dashboard_help` | Dashboard help | read |
| `cmi_search_knowledge` | Search CMI knowledge base | read |
| `gmail_search` | Search Gmail | read |
| `gmail_get_thread` | Read an email thread | read |
| `drive_list_recent` | Recent Drive files | read |
| `drive_read_file` | Read a Drive file | read |
| `sheets_get_values` | Read a Google Sheet | read |
| `calendar_list_events` | Google Calendar events | read |

## Website wording (Home)

| Tool | What it does | Risk |
| --- | --- | --- |
| `cmi_site_text_read` | Read a website page's wording | read |
| `cmi_site_text_draft` | Draft website wording | write |
| `cmi_site_text_publish` | Publish website wording | high |

## Backups

Admins and Super Admins see the status; only Super Admins start a backup or change the schedule and what's included. Backups live on the office server in Garage, under `CMI Backups/` (see `docs/features/office-backup/RESTORE.md`).

| Tool | What it does | Risk |
| --- | --- | --- |
| `cmi_backup_status` | How backups are doing: last good one, a run in progress, recent runs, where they're kept | read |
| `cmi_backup_run` | Start a backup to the office server now | write |
| `cmi_backup_settings` | Change the backup schedule or what's included (database, storage areas) | write |
