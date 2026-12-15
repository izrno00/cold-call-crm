# CallScan: Database Schema (Supabase Postgres)

Last updated: 2026-12-14
Status: **partly applied.** M0 created all enums, `profiles`, `set_updated_at()`, `is_admin()` and the signup trigger. M1 added `invites`, the onboarding trigger and the timezone guard. M2 task 1 added `lists`, `leads`, the `list_summaries` view and the `leads_classify_guard` trigger. M2 task 3 added `imports`, `find_duplicates` and `import_leads`. M2 task 4 added `merge_lists`. M3 task 1 added `leads.search_key`. M3 task 2 added `delete_leads`. M3 task 3 added `status_changes`, `set_lead_status` and `undo_status_change`. M4 task 1 added `dashboard_daily` and `dashboard_callbacks`. M5 task 1 added `sales`, `commissions` and `commission_payments` with their views and functions. M5 task 3 let the admin set Lost on callers' leads in the queue. M5 task 5 filled in `sales` in `dashboard_daily` and added `dashboard_earnings`. M5 task 6 added `admin_user_stats` and `admin_update_user_settings`. M6 task 1 added `transfers` and the functions to send leads and cancel a transfer. M6 task 2 added `respond_transfer`. M7 task 1 added `notifications` with its triggers and the first cron job. Other tables arrive with their milestones. Each migration that implements part of this design must update the relevant section and append to the [Migration log](#9-migration-log).

Read with [PRD.md](PRD.md) (the business rules referenced as §x) and [Tech.md](Tech.md) (the migration workflow).

Conventions:
- Primary keys are `uuid default gen_random_uuid()`, except `status_changes`, which uses `bigint generated always as identity` because it's a high-volume log.
- Every table has `created_at timestamptz not null default now()`. Mutable tables also have `updated_at`, maintained by the `set_updated_at()` trigger.
- Money is `numeric(12,2)` with `currency char(3) not null default 'EUR'`.
- All timestamps are `timestamptz` (UTC). The user's timezone is in `profiles.timezone`.
- RLS is **enabled on every table**. Policies use `(select auth.uid())` (wrapped in a sub-select for performance) and `public.is_admin()`.
- Anything multi-step or permission-sensitive is done by a `security definer` function with `set search_path = ''`, which validates `auth.uid()` and the role itself.
- `anon` gets no access to any table or function.

Extensions: `pgcrypto` (installed), `citext` (installed in M0, schema `extensions`; usernames, emails), `pg_cron` (installed in M7 task 1, schema `pg_catalog`), `pg_net` (scheduled HTTP calls; installed when first used), `supabase_vault` (installed, secrets for cron).

---

## 1. Enums

| Enum | Values |
| --- | --- |
| `user_role` | `admin`, `caller` |
| `lead_status` | `new`, `no_answer`, `call_later`, `demo_awaiting`, `demo_sent`, `pending_payment`, `sold`, `lost` |
| `lost_reason` | `not_interested`, `has_someone`, `too_expensive`, `business_closed`, `wrong_number`, `demo_not_bought` |
| `demo_channel` | `email`, `whatsapp`, `facebook`, `instagram` |
| `website_kind` | `web`, `social`, `booking`, `none` |
| `list_source` | `import`, `manual`, `merge`, `transfer` |
| `transfer_status` | `pending`, `accepted`, `declined`, `cancelled` |
| `invite_status` | `pending`, `accepted`, `revoked` |
| `notification_type` | `demo_sent`, `sold`, `lead_lost`, `sale_cancelled`, `payment_recorded`, `transfer_received`, `transfer_accepted`, `transfer_declined`, `queue_new`, `audit_finished`, `audit_failed` (recreated in M7 task 1) |
| `audit_status` | `queued`, `running`, `done`, `failed` |
| `audit_step` | `fetch`, `pagespeed`, `ranking`, `analyze`, `finalize` |
| `audit_rating` | `good`, `average`, `bad` |
| `report_language` | `en`, `hr` |

Admin-only statuses: `demo_sent`, `sold`. Positive-answer statuses: `demo_awaiting`, `pending_payment` (PRD §4.1).

---

## 2. Tables

### 2.1 `profiles`
One row per auth user, created by the `on_auth_user_created` trigger. **Email is not stored here.** It stays in `auth.users`, so profiles can be readable by every signed-in user (for username lookup) without exposing emails.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | FK → `auth.users(id)` on delete cascade |
| `username` | citext unique | Null until onboarding. Check: `^[a-z0-9_.-]{3,30}$` (case-insensitive) |
| `role` | user_role | default `caller` |
| `is_active` | boolean | default true |
| `deactivated_at` | timestamptz | |
| `timezone` | text | default `'Europe/Zagreb'`. Must be a name in `pg_timezone_names` (trigger `profiles_check_timezone`) |
| `report_language` | report_language | default `en` |
| `morning_email_enabled` | boolean | default true |
| `last_morning_email_on` | date | The user's local day of their last morning email, so a day has only one |
| `audit_daily_limit` | int | default 10, check ≥ 0. Set by the admin, 0 to 1000 (`admin_update_user_settings`). |
| `ranking_check_allowed` | boolean | default false. Set by the admin. |
| `created_at`, `updated_at` | timestamptz | |

Column privileges: `authenticated` may update only `username`, `timezone`, `report_language` and `morning_email_enabled`. `service_role` can't update the table (and can't read `auth.users`), so `last_morning_email_on` is written only by `mark_morning_email_sent` (§6). Role, active state and audit settings change only through admin RPCs.

Because users write `timezone` directly, the `profiles_check_timezone` trigger rejects any name Postgres doesn't know (error `22023`): one bad value would break the per-user time maths. The app offers the same list (`Intl.supportedValuesOf('timeZone')`; all 418 names were checked against `pg_timezone_names` in M1).

### 2.2 `invites`
Admin-only. `auth.admin.inviteUserByEmail` creates the auth user (and, through `handle_new_user`, the profile) when the invite is **sent**, so `user_id` is known from the start.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `email` | citext | Unique where `status = 'pending'` (index `invites_pending_email_key`) |
| `invited_by` | uuid FK → profiles | default `auth.uid()` |
| `status` | invite_status | default `pending`. Check: `accepted` needs `accepted_at`, `revoked` needs `revoked_at` |
| `user_id` | uuid FK → profiles, null | The account the invite created. On delete set null (revoking deletes that account) |
| `last_sent_at` | timestamptz | default `now()`. Updated on resend; the link expires 24 h after it |
| `accepted_at` | timestamptz | Set by `on_profile_onboarded` |
| `revoked_at` | timestamptz | |
| `created_at`, `updated_at` | timestamptz | |

Indexes: `(invited_by)`, `(user_id)` (FK indexes).

### 2.3 `lists`
**Applied** (M2 task 1, migration 4).

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `owner_id` | uuid FK → profiles | on delete cascade, default `auth.uid()` |
| `name` | text | Check: `char_length(btrim(name)) between 1 and 100`. Duplicate names are allowed. |
| `note` | text | The sender's note for transferred lists |
| `source` | list_source | default `manual` |
| `sent_by` | uuid FK → profiles, null | Shown as "Sent by [username]" |
| `transfer_id` | uuid, null | FK → transfers, on delete set null (M6 task 1). The transfer that created this list. |
| `created_at`, `updated_at` | timestamptz | |

Indexes: `(owner_id, created_at desc)`, `(sent_by) where sent_by is not null`.

Column privileges: `authenticated` may insert only `name`, `owner_id` and `source`, and update only `name`. A direct insert must be `source = 'manual'` with no `sent_by` or `transfer_id` (policy); imports, merges and transfers go through RPCs.

### 2.4 `imports`
**Applied** (M2 task 3, migration 5). One row per CSV import. Keeps the skipped rows so the user can view them later (PRD §7.2). Inserted only by `import_leads`; `merge_lists`, `respond_transfer` and `deactivate_user` move a row to another list or owner.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `owner_id` | uuid FK → profiles | on delete cascade |
| `list_id` | uuid FK → lists, on delete set null | The list the leads went into. `merge_lists` moves it to the merged list, and `respond_transfer` to the receiver's new list when a whole list moved and the old one is deleted, so the skipped rows stay viewable there. |
| `file_name` | text | 1–255 characters |
| `total_rows`, `imported_count`, `duplicate_count`, `invalid_count` | int | `total_rows` ≤ 2000. `invalid_count` = no_phone + no_name + closed. Unticked rows = `total_rows − imported − duplicate − invalid`. |
| `skipped_rows` | jsonb | `[{ row: n, reason: 'duplicate'|'no_phone'|'no_name'|'closed'|'unticked', match?, data: {...} }]`. `match` is `{list, username}` for a lead already in the team's lists, or `{row}` for an earlier row of the same file. `data` is the row's template columns as read from the file (plus `working_hours_csv_compatible`). |
| `created_at` | timestamptz | |

Checks: the file name length, counts ≥ 0 that add up to at most `total_rows`, and `skipped_rows` is an array. Indexes: `(list_id, created_at desc)`, `(owner_id)`.

Column privileges: `authenticated` has `select` and `delete` only; no direct insert or update.

### 2.5 `leads`
**Applied** (M2 task 1, migration 4), with the status, counter and follow-up columns from the start. M3 task 1 (migration 8) added `search_key`.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `list_id` | uuid FK → lists | on delete cascade |
| `owner_id` | uuid FK → profiles | Denormalized from the list, for RLS and stats. Kept in sync by the RPCs. |
| **Template fields** | | |
| `company` | text not null | CSV `name` |
| `phone` | text | As imported |
| `phone_normalized` | text | E.164, used for the duplicate check |
| `website_url` | text | The `website` value, cleaned by `lib/website/normalize.ts` (percent-decoded, `https://` added, tracking params dropped), whatever its kind |
| `website_domain` | text | Normalized (lower-case, no `www.`, no path). Used for audit matching. Set only when `website_kind = 'web'`. |
| `website_kind` | website_kind | default `none` (PRD §7.4) |
| `booking_url` | text | `booking_appointment_link`, or the website when it is a booking platform |
| `type`, `city`, `country` | text | |
| `google_url` | text | CSV `location_link` |
| `place_id` | text | Google place ID, the primary duplicate key |
| **Contact and enrichment** | | |
| `owner_name` | text | Entered by hand |
| `email`, `facebook_url`, `instagram_url` | text | From add-on columns, social links in the CSV, audit findings or entered by hand |
| `working_hours` | jsonb | Parsed from CSV by `lib/hours.ts`: `{ "mon": [["08:00","20:00"]], …, "sun": [] }`, all 7 days, a closed day is `[]`, "Open 24 hours" is `[["00:00","24:00"]]`, and an overnight range has its end before its start |
| `google_rating` | numeric(2,1) | |
| `google_reviews` | int | |
| **Status** | | |
| `status` | lead_status | default `new` |
| `status_changed_at` | timestamptz | |
| `callback_at` | timestamptz | Required when `call_later` |
| `demo_channel` | demo_channel | Required for `demo_awaiting` and `pending_payment` |
| `demo_contact` | text | Same |
| `demo_link` | text | Required for `demo_sent` |
| `demo_note` | text | The admin's optional note |
| `demo_sent_at` | timestamptz | |
| `agreed_price` | numeric(12,2) | Required for `pending_payment` |
| `lost_reason` | lost_reason | Optional, only when `lost` |
| `follow_up_at` | timestamptz | The start of the follow-up's due day in the owner's timezone; null when there is none. Set by `set_lead_status`, read as described in "Reminders" below. |
| **Counters** (maintained by RPCs) | | |
| `call_count` | int | default 0 |
| `last_call_at` | timestamptz | |
| `last_call_status` | lead_status | |
| **Other** | | |
| `notes` | text | A single free-text note, at most 5,000 characters (check `leads_notes_length`, M3 task 2) |
| `search_key` | text not null, generated stored | What the lead search matches with `ilike`: `company` and `owner_name` in lower case with accents folded (`ć` → `c`), plus the digits of `phone` and `phone_normalized`. Read-only. `lib/search.ts` folds the typed text with the same letter map, and a test compares the two. No trigram index: queries are already limited to one owner's leads. |
| `pending_transfer_id` | uuid, null | FK → transfers, on delete set null (M6 task 1). The lead is locked while this is set. It is also the only record of which leads are in a pending transfer. |
| `created_at`, `updated_at` | timestamptz | |

Check constraints (the DB enforces the required fields from PRD §4.1):
- `status <> 'call_later' or callback_at is not null`
- `status not in ('demo_awaiting','pending_payment') or (demo_channel is not null and demo_contact is not null)`
- `status <> 'pending_payment' or agreed_price is not null`
- `status <> 'demo_sent' or demo_link is not null`
- `lost_reason is null or status = 'lost'`

Indexes:
- `(owner_id, list_id, status)`
- `(list_id, created_at)`
- `(place_id)` and `(phone_normalized)` (team-wide duplicate checks)
- `(owner_id, callback_at) where status = 'call_later'`
- `(owner_id, follow_up_at) where follow_up_at is not null`
- `(owner_id, website_domain)`
- `(status) where status in ('demo_awaiting','pending_payment')` (admin queue)
- `(list_id) where pending_transfer_id is not null` (the lists delete policy and transfers; added in M2)
- `(pending_transfer_id) where pending_transfer_id is not null` (a transfer's leads, and the admin's policy on `transfers`; added in M6)

Also: `company` must not be blank, and `google_rating` must be between 0 and 5. Insert grants additionally include `working_hours`, `google_rating`, `google_reviews`; update grants are the same list without `list_id`/`owner_id`.

Column privileges: `authenticated` may insert or update only the editable fields: `company`, `phone`, `phone_normalized`, `website_*`, `booking_url`, `type`, `city`, `country`, `google_url`, `owner_name`, `email`, `facebook_url`, `instagram_url`, `notes`, and `list_id`/`owner_id` on insert. **Status, counters, follow-up and transfer columns change only through the RPCs.**

**Reminders: how to read `callback_at` and `follow_up_at`** (M3 task 5). The lead row uses `lib/leads/reminder.ts`. M4 (dashboard), M5 (Follow-ups page) and M7 (morning email, notifications) must use the same rules in SQL, with `tz` = the **lead owner's** `profiles.timezone`:

| State | Condition |
| --- | --- |
| Overdue callback | `status = 'call_later' and callback_at < now()` |
| Open follow-up | `follow_up_at is not null` (status is `demo_sent`, or `no_answer` after a demo) |
| Follow-up due or overdue | `follow_up_at <= now()` |
| Follow-up overdue | `now() >= ((follow_up_at at time zone tz)::date + 3)::timestamp at time zone tz`: 3 **calendar** days after the due day starts, not 72 hours, because of daylight saving |

Don't filter follow-ups by `status = 'demo_sent'`: that would miss the ones kept open by a No answer.

### 2.6 `status_changes`: the dial log
**Applied** (M3 task 3, migration 10). Every status change, made by a caller or the admin. Dials = rows where `is_dial`. **Rows survive lead or list deletion and transfers.** Written only by `set_lead_status`; `undo_status_change` deletes a row.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | bigint identity PK | |
| `lead_id` | uuid FK → leads, null, on delete set null | Null once the lead is deleted |
| `company` | text not null | Snapshot for Recent activity after deletion |
| `actor_id` | uuid FK → profiles, on delete cascade | The user who picked the status (gets the dial) |
| `from_status`, `to_status` | lead_status not null | |
| `is_dial` | boolean not null | true for the owner's picks of caller statuses, false for `demo_sent` / `sold` and for anything the admin does on someone else's lead |
| `lost_reason` | lost_reason, null | Copied for stats |
| `previous` | jsonb not null | The lead's `status`, `status_changed_at`, `callback_at`, `demo_channel`, `demo_contact`, `demo_link`, `demo_note`, `demo_sent_at`, `agreed_price`, `lost_reason`, `follow_up_at`, `call_count`, `last_call_at` and `last_call_status` before the change, for undo. Notes and contact details aren't in it: they stay after an Undo. |
| `created_at` | timestamptz | |

Indexes:
- `(actor_id, created_at desc) where is_dial`
- `(lead_id, created_at desc)`
- `(created_at) where is_dial` (team stats)

Privileges: `authenticated` has `select` only (policy: `actor_id = auth.uid()` or admin); no insert, update or delete grant, and nothing at all for `anon`.

A **positive answer** is `is_dial and to_status in ('demo_awaiting','pending_payment')`.

### 2.7 `sales` (admin-only)
**Applied** (M5 task 1, migration 12), like §2.8 and §2.9. `authenticated` has SELECT only: every write goes through the RPCs in §6. Sale and payment dates are plain `date`s: the admin picks a day, so no timezone can move a sale to another month. "Not in the future" means today in the **admin's** timezone, checked by the RPCs; the tables check only that the day is 2000-01-01 or later. A profile with sales, commissions or payments can't be deleted (`on delete restrict`).

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `lead_id` | uuid FK → leads, on delete set null | Unique (nulls don't count): one sale per lead |
| `company` | text | Snapshot |
| `seller_id` | uuid FK → profiles | The lead's owner at the time of sale (credited with the sale) |
| `sold_by` | uuid FK → profiles | The admin |
| `sale_amount` | numeric(12,2) | check > 0. **Visible to the admin only** |
| `currency` | char(3) | `EUR` |
| `sold_on` | date | "Sales this month" counts by this. Not in the future. |
| `note` | text | Only the admin sees it. At most 2,000 characters |
| `created_at`, `updated_at` | timestamptz | |

Index: `(seller_id, sold_on)`, `(sold_on)`, and the other foreign keys.

### 2.8 `commissions`
One per sale whose seller isn't the admin. Readable by the seller. It holds denormalized `company` and `sold_on`, so callers never need to read `sales`.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `sale_id` | uuid FK → sales, unique, on delete restrict | |
| `user_id` | uuid FK → profiles | The caller |
| `company` | text | Snapshot |
| `sold_on` | date | Copied from the sale, and kept equal by `update_sale` |
| `amount` | numeric(12,2) | check ≥ 0 (a sale can have no commission) |
| `currency` | char(3) | |
| `created_at`, `updated_at` | timestamptz | |

### 2.9 `commission_payments`
| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `commission_id` | uuid FK → commissions, on delete cascade | |
| `user_id` | uuid FK → profiles | Denormalized for RLS. The trigger always sets it to the commission's |
| `amount` | numeric(12,2) | check > 0 |
| `paid_on` | date | Not in the future |
| `note` | text | The caller sees it. At most 2,000 characters |
| `created_by` | uuid FK → profiles | The admin |
| `created_at` | timestamptz | |

Also `updated_at`. Indexes: `(user_id, paid_on)` and the foreign keys. A trigger stops payments from exceeding the commission amount.

### 2.10 `transfers`
**Applied** (M6 task 1, migration 17). One row per sending. Written only by `send_leads`, `respond_transfer`, `cancel_transfer` and `deactivate_user`.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `from_user`, `to_user` | uuid FK → profiles (cascade) | Must differ |
| `status` | transfer_status | default `pending` |
| `note` | text, null | At most 1,000 characters |
| `list_name` | text | 1–100 characters. The name the receiver's new list gets: the list's name when it was sent, or "Leads from [sender]" |
| `source_list_id` | uuid FK → lists, set null | Set when a **whole list** was sent; null for selected leads or one lead |
| `lead_count` | int | > 0, as it was when sent |
| `status_counts` | jsonb | Leads per status when sent: `{"new": 80, "no_answer": 12}` |
| `created_at` | timestamptz | |
| `responded_at` | timestamptz, null | When it was accepted, declined or cancelled |

**There is no `transfer_items` table.** While a transfer waits, `leads.pending_transfer_id` says which leads are in it, and they can't change, so the stored counts stay right. The receiver reads only this row, never the leads. The list made by accepting is found through `lists.transfer_id`.

Indexes: `(to_user) where status = 'pending'`, `(from_user) where status = 'pending'`, `(source_list_id)`. `lists` also has `(transfer_id) where transfer_id is not null`.

### 2.11 `notifications`
**Applied (M7 task 1).** One row per person and event. It stores facts, not text: `lib/notifications/` builds the text and the link.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `user_id` | uuid FK → profiles, on delete cascade | The recipient |
| `type` | notification_type | |
| `data` | jsonb, default `{}` | An object (check `notifications_data_object`), by type below |
| `lead_id` | uuid FK → leads, on delete set null | The lead to open. The notification stays when the lead is deleted |
| `transfer_id` | uuid FK → transfers, on delete cascade | |
| `status_change_id` | bigint FK → status_changes, on delete cascade | Set for `demo_sent`, `lead_lost` and `queue_new`. `undo_status_change` deletes the log row, and the notification goes with it |
| `read_at` | timestamptz, null | Null = unread |
| `created_at` | timestamptz | |

| `type` | Written by | Goes to | `data` |
| --- | --- | --- | --- |
| `demo_sent` | `status_changes_notify` | the lead's caller | `company, demo_link, follow_up_at` |
| `lead_lost` | `status_changes_notify` | the lead's caller | `company, lost_reason` |
| `queue_new` | `status_changes_notify`, when a caller's lead **enters** Demo awaiting or Pending payment | every active admin | `company, username, status, agreed_price` (the price only for Pending payment; a lead can still hold one from an earlier deal) |
| `sold` | `mark_sold` | the seller | `company, commission, paid` |
| `sale_cancelled` | `cancel_sale` | the commission's user | `company` |
| `payment_recorded` | `record_commission_payment`, `pay_all_commissions` (one row for all) | the paid user | `amount, sales`, and `company` if it is one sale |
| `transfer_received` | `transfers_notify_sent` | the receiver | `username, list_name, whole_list, lead_count` |
| `transfer_accepted`, `transfer_declined` | `transfers_notify_ended` | the sender | the same |
| `audit_finished`, `audit_failed` | not yet (M8) | | |

Nobody is told about their own action, and inactive users get nothing. `whole_list` of an answer is copied from the receiver's row, because accepting can delete the list before the transfer is updated.

Indexes: `(user_id, created_at desc)`, `(user_id) where read_at is null`, and one per foreign key (`lead_id`, `transfer_id`, `status_change_id`) where not null. The table is in the `supabase_realtime` publication. Rows older than 90 days are deleted every night (§7).

### 2.12 `audits`
The row is both the job and the result (Tech.md §5).

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `owner_id` | uuid FK → profiles | |
| `lead_id` | uuid FK → leads, on delete set null | The lead it was started from, if any (used for the search phrase and business context) |
| `batch_id` | uuid | Groups audits started together |
| `url` | text | As entered |
| `domain` | text | Normalized. **Audits are matched to leads by `(owner_id, domain)`.** |
| `status` | audit_status | default `queued` |
| `step` | audit_step | The next step to run |
| `progress` | smallint | 0–100 |
| `attempts` | smallint | Retries of the current step |
| `locked_until` | timestamptz | Worker lease |
| `error_reason` | text | Plain-language "Couldn't audit" reason |
| `include_ranking` | boolean | |
| `search_phrase` | text | |
| `language` | report_language | Copied from the profile at enqueue time |
| `rating_design`, `rating_seo`, `rating_speed`, `rating_cta` | audit_rating | |
| `report` | text | check `char_length between 300 and 600` when `status = 'done'` |
| `findings` | jsonb | Intermediate and extra data: `{ fetch: {...}, pagespeed: {...}, ranking: {...}, https: bool, outdated: [...], socials: {...}, opener_topics: [...] }` |
| `model` | text | |
| `input_tokens`, `output_tokens` | int | |
| `cost_estimate_usd` | numeric(8,4) | Includes the SERP cost if any |
| `started_at`, `finished_at` | timestamptz | |
| `created_at`, `updated_at` | timestamptz | |

Indexes:
- **unique** `(owner_id, domain) where status = 'done'` (a re-audit replaces the old one)
- `(status, locked_until) where status in ('queued','running')`
- `(owner_id, created_at desc)`

Added to the `supabase_realtime` publication (progress updates).

---

## 3. Views

| View | Definition | Security |
| --- | --- | --- |
| `commission_balances` | **Applied (M5 task 1).** Per commission: `id, user_id, sale_id, company, sold_on, amount, currency, paid = coalesce(sum(payments.amount),0), owed = amount - paid` | `security_invoker = true`, so the RLS of the underlying tables applies |
| `sales_overview` | **Applied (M5 task 1).** The sale (`id, lead_id, company, seller_id, sale_amount, currency, sold_on, note, created_at`) + `seller_username`, `seller_active` + `commission_id, commission, paid, owed` (null for the admin's own sales) + `previous_status`, the status `cancel_sale` puts the lead back to (null when the lead was deleted) | `security_invoker = true`, so only the admin gets rows |
| `list_summaries` | **Applied (M2 task 1).** `lists.*` + `lead_count` (int) + `sent_by_username` | `security_invoker = true`. `authenticated` has select only. |

---

## 4. Row-level security

`is_admin()` = `exists(select 1 from public.profiles where id = (select auth.uid()) and role = 'admin' and is_active)`. It is a `stable security invoker` function: every signed-in user can already read `profiles`, so it needs no elevated rights (a definer version triggers Supabase advisor lint 0029). `execute` is granted to `authenticated` only. In policies, call it as `(select public.is_admin())`.

| Table | SELECT | INSERT | UPDATE | DELETE |
| --- | --- | --- | --- | --- |
| `profiles` | any authenticated user (no emails stored) | trigger only | own row (allowed columns only) | — |
| `invites` | admin | admin (through a Server Action) | admin | admin. All four policies are `to authenticated using/with check ((select public.is_admin()))`; `anon` has no grants. |
| `lists` | owner | owner, and only a manual list (`source = 'manual'`, no `sent_by`/`transfer_id`) | owner (`name` only) | owner, not while any of its leads is locked by a pending transfer |
| `imports` | owner | through `import_leads` only (no insert grant) | — | owner |
| `leads` | owner; **admin** where `status in ('demo_awaiting','demo_sent','pending_payment','sold')` or `follow_up_at is not null` | owner, into own list | owner, editable columns only, `pending_transfer_id is null` | owner, `pending_transfer_id is null` |
| `status_changes` | `actor_id = auth.uid()`; admin all (one policy, `select` grant only) | through `set_lead_status` only | — | through `undo_status_change` only |
| `sales` | **admin only** | `mark_sold` only | `update_sale` only | `cancel_sale` only. No write grants, like the next two. |
| `commissions` | `user_id = auth.uid()`; admin (one policy) | `mark_sold` only | `update_sale` only | `cancel_sale` only |
| `commission_payments` | `user_id = auth.uid()`; admin (one policy) | through the payment RPCs (and `mark_sold` when already paid) | `update_commission_payment` | `delete_commission_payment` |
| `transfers` | `from_user` or `to_user` = me; **admin** also while it holds a lead they can see (so the queue can say "Sending to ana") | through `send_leads` | through `respond_transfer` (the receiver), `cancel_transfer` (the sender) and `deactivate_user` | — |
| `notifications` | `user_id = auth.uid()` (also for the admin) | triggers and the sales functions only (no insert grant) | own (`read_at` only) | — (only through Undo, a cancelled transfer and the nightly cleanup) |
| `audits` | owner | through `enqueue_audit` | service role (worker) | owner |

The admin's read policy on `leads` gives the queue, follow-up overview and sold views. The admin still **cannot** write to another user's leads except through `set_lead_status` (Demo sent and Lost), `mark_sold` and `cancel_sale`. `set_lead_status` and `mark_sold` work only on leads in Demo awaiting, Demo sent or Pending payment, or with an open follow-up.

---

## 5. Triggers

| Trigger | Table | Purpose |
| --- | --- | --- |
| `on_auth_user_created` | `auth.users` after insert | Calls `handle_new_user()` (security definer, not executable by API roles): inserts a `profiles` row. Note: for invites this fires when the invite is **sent**, not accepted. |
| `on_profile_onboarded` | `profiles` after update of `username`, when `old.username is null and new.username is not null` | Calls `handle_profile_onboarded()` (security definer, `search_path = ''`, not executable by API roles): sets the pending invite with `user_id = new.id` to `accepted`, `accepted_at = now()`. **Replaces** the earlier plan to do this in `handle_new_user`. |
| `profiles_check_timezone` | `profiles` before insert or update of `timezone` | Rejects names not in `pg_timezone_names` (`22023`) |
| `set_updated_at` | All tables with `updated_at` | Sets `updated_at = now()` |
| `leads_classify_guard` | `leads` before insert/update | **Applied (M2 task 1).** Clears `lost_reason` if the status isn't `lost`, and sets `owner_id` to the list's owner. Security invoker: a list the caller can't see reads as missing and the write fails with `42501` "List not found". |
| `status_changes_notify` | `status_changes` after insert, when the row has a lead and goes to `demo_awaiting`, `pending_payment`, `demo_sent` or `lost` | **Applied (M7 task 1).** Calls `notify_status_change()`: the notifications of §2.11. Only for callers' leads, never the admin's own. |
| `transfers_notify_sent`, `transfers_notify_ended` | `transfers` after insert (pending) and after update of `status` away from `pending` | **Applied (M7 task 1).** Both call `notify_transfer()`. Sent: tells the receiver. Accepted or declined: marks the receiver's notification read and tells the sender. Cancelled, also by a deactivation: deletes the receiver's notification and tells nobody. |
| `payments_not_exceed` | `commission_payments` before insert/update | **Applied (M5 task 1).** Locks the commission row, rejects payments whose total would exceed its amount (`22023`), and sets `user_id` from the commission |

---

## 6. Functions (RPC)

All are `security definer`, `set search_path = ''`, with `execute` revoked from `public` and `anon`. "Admin" means the function raises an error unless `is_admin()`. "Service" means `execute` is granted only to `service_role`.

| Function | Who | Purpose |
| --- | --- | --- |
| `require_admin() → date`, `money_amount(...)`, `money_day(...)`, `money_note(...)` | no API role | **Applied (M5 task 1).** Helpers of the sales functions, `execute` revoked from everyone. `require_admin` raises `42501` unless the caller is an active admin, and returns today in their timezone. The others check and clean an amount, a day and a note, or raise `22023` with a message the app can show. |
| `add_notification(p_user, p_type, p_data, p_lead, p_transfer, p_change) → void` | no API role | **Applied (M7 task 1).** Writes one notification (§2.11). Skips an inactive user, and the person who did the action. `security invoker`, because only definer functions (and triggers they fire) call it. The same goes for `notify_status_change()` and `notify_transfer()` (§5). |
| `is_admin() → boolean` | any | Role check used by policies. **Exception to the definer rule above:** `security invoker` (see §4). |
| `set_lead_status(p_lead_id uuid, p_status lead_status, p_details jsonb default '{}') → jsonb` | owner / admin | **Applied (M3 task 3, changed in M5 task 3).** **The only way to change a status.** `security definer`; returns `{ change_id, lead }`, where `lead` holds the new status, call and follow-up fields, `notes` and the three contact fields, so the client needn't refetch. The lead row is locked `for update`, so one change runs at a time per lead. **Who:** the owner, or the admin setting `demo_sent` or `lost` on someone else's lead while it is in Demo awaiting, Demo sent or Pending payment, or has an open follow-up. If it isn't there any more: `55000`, "The caller has changed this lead". The admin's pick never changes a caller's `notes` or contact details; those keys are ignored there. A lead that isn't yours reads as missing (`P0002`). **Refused:** `sold` always (`42501`, "use mark_sold"); `demo_sent` by a caller (`42501`); any other status by the admin on someone else's lead (`42501`); any change to a Sold lead or one in a pending transfer (`55000`). **Required details per status** (`22023` when missing or invalid; the messages are plain English because the app shows them): `call_later` needs a future `callback_at`; `demo_awaiting` needs channel and contact; `pending_payment` needs those and `agreed_price` > 0 (at most 9,999,999,999.99, rounded to 2 decimals); `demo_sent` needs an http(s) `demo_link` (no spaces) and may carry `demo_note` (replaced each time, so blank clears it); `lost_reason` is optional and replaced each time (blank = Skip). Demo channel, contact, link and price are **kept from before** when not sent, and a status doesn't clear them; `callback_at` is cleared when leaving `call_later`, `lost_reason` when leaving `lost`. `p_details` may also carry `notes` (replaces the note; trimmed, blank clears it, at most 5,000 characters) and `email` / `facebook_url` / `instagram_url`, written only when the lead's field is empty. **Dial:** `is_dial` = the actor owns the lead and the status isn't `demo_sent` / `sold`; a dial adds 1 to `call_count` and sets `last_call_at` / `last_call_status`. Picking the current status again is another dial. **Follow-up** (the start of a day in the **lead owner's** timezone, not the actor's): `demo_sent` sets it to today + 2 days and `demo_sent_at = now()`; `no_answer` on a lead that has one sets it to tomorrow, or keeps it if that is later; every other status clears it. Saves the previous fields in `previous` and inserts the log row. `execute` for `authenticated` only. |
| `undo_status_change(p_change_id bigint) → jsonb` | the actor | **Applied (M3 task 3).** `security definer`. Allowed only for the actor's own change that is the **latest on its lead** (by any user), at most **15 seconds** old (the toast shows 10), on a lead that isn't in a pending transfer. Restores `previous` (so the counter and `last_call_*` go back too), deletes the log row, and returns the lead's fields in the same shape as `set_lead_status`'s `lead`. Notes and contact details saved with the pick stay. Refusals are errors whose **message** is the code: `undo_not_found` (`P0002`: not yours, doesn't exist, or already undone), `undo_lead_gone`, `undo_too_late`, `undo_superseded`, `undo_locked` and, since M5 task 1, `undo_sold` (a change to Sold: use `cancel_sale`) (all `55000`). `execute` for `authenticated` only. |
| `mark_sold(p_lead_id uuid, p_sale_amount numeric, p_commission numeric, p_sold_on date, p_note text, p_commission_paid boolean) → jsonb` | admin | **Applied (M5 task 1).** Like all sales functions it raises `42501` (not an active admin), `P0002` (not found), `55000` (the state refuses) or `22023` (a bad value; the message can be shown). Locks are always taken in the order lead, sale, commission, payment. Own lead: any status, and a commission is refused. A caller's lead: only while in the queue or with an open follow-up, and a commission ≥ 0 is required. Sets `sold` (a non-dial `status_changes` row with `previous`), inserts the `sales` row and the `commissions` row, and with `p_commission_paid` a full payment dated today. Returns `{ sale_id, lead }`. Since M7 task 1 it tells the seller, once, also when the commission is already paid. |
| `update_sale(p_sale_id uuid, p_sale_amount numeric, p_commission numeric, p_sold_on date, p_note text)` | admin | **Applied (M5 task 1).** Replaces all four values. The commission can't go below what is paid, and must be null for the admin's own sale. Keeps `commissions.sold_on` equal. |
| `cancel_sale(p_sale_id uuid)` | admin | **Applied (M5 task 1).** `55000` while payments exist, or while the lead is in a pending transfer. If the lead was deleted, it only removes the records. Restores the lead from `previous` of its `sold` log row, and deletes that row, the commission and the sale. Since M7 task 1 it tells the commission's user; their Sold notification stays. `undo_status_change` refuses a `sold` change, so this is the only way back. |
| `sales_totals(p_month date default null) → table(...)` | admin | **Applied (M5 task 1).** `security invoker`, and `42501` for anyone but the admin. `p_month` is any day of the month. Count, revenue, commission, paid and owed of a month's sales, or of all. |
| `record_commission_payment(p_commission_id uuid, p_amount numeric, p_paid_on date, p_note text)`, `update_commission_payment(...)`, `delete_commission_payment(...)` | admin | **Applied (M5 task 1).** Amount > 0 and at most what is owed. Since M7 task 1, recording a payment tells its user; editing or deleting one doesn't. |
| `pay_all_commissions(p_user uuid, p_paid_on date, p_note text, p_expected_total numeric) → int` | admin | **Applied (M5 task 1).** One payment per open commission, in one transaction. `55000` if the total owed isn't the expected one. Since M7 task 1 it sends one notification with the total. |
| `find_duplicates(p_place_ids text[], p_phones text[]) → table(key text, kind text, list_name text, owner_username text)` | any active user | **Applied (M2 task 3).** A team-wide duplicate check that returns only the match info, never lead data: one row per matched key (`kind` = `place_id` or `phone`), preferring the caller's own lead, then the newest. At most 2,000 keys of each kind (`22023`). |
| `import_leads(p_target jsonb, p_file_name text, p_rows jsonb, p_skipped jsonb, p_total int) → jsonb` | any active user | **Applied (M2 task 3).** `p_target` is `{"mode":"new","name":…}` (creates a `source = import` list) or `{"mode":"existing","list_id":…}` (the caller's own list, locked `for update`; `42501` if not theirs, `55000` if it has a lead in a pending transfer). Inserts only the template fields from `p_rows` (`jsonb_to_recordset`; status, counters and owner can't be passed), with `owner_id = auth.uid()`, status `new` and `created_at = now() + n µs` so leads keep the file's row order. Inserts the `imports` row with counts from the `p_skipped` reasons. Checks: `p_rows + p_skipped = p_total ≤ 2000`, known skip reasons, a non-blank file name and list name (`22023`). One transaction. Returns `{ list_id, import_id }`. The Server Action re-maps and re-checks every row before calling it. |
| `delete_leads(p_ids uuid[]) → uuid[]` | owner | **Applied (M3 task 2).** **`security invoker`**, so the existing delete policy decides: only the caller's own leads without a pending transfer go, and the admin can't delete a caller's lead. Takes 1–2,000 ids (else `22023`; an RPC because that many ids don't fit in a URL, and for one transaction). Ids that don't exist, belong to someone else or are locked are skipped without an error. Returns the ids that were really deleted, so the app can drop exactly those rows. `execute` for `authenticated` only. |
| `merge_lists(p_list_ids uuid[], p_name text) → uuid` | owner (any active user, own lists) | **Applied (M2 task 4).** Takes 2–100 distinct list ids (nulls and repeats dropped, else `22023`) and a 1–100-character name (trimmed, `22023`). Locks the lists `for update` in id order; `42501` unless every id is the caller's list, `55000` if any has a lead in a pending transfer. Creates the new list (`source = merge`, no `sent_by`/`note`/`transfer_id`), moves the leads (`list_id`; statuses, counters and `created_at` are kept), moves `imports.list_id`, deletes the source lists. One transaction. Returns the new list id. |
| `send_preview(p_lead_ids uuid[] default null, p_list_id uuid default null) → jsonb` | any active user | **M6 task 1.** `stable`, **`security invoker`**, filtered by owner. What sending these leads (1–2,000) **or** this list would do: `{ sendable, sold, sending, demo_awaiting, demo_sent, pending_payment, due }`. `sold` and `sending` (already in a transfer) are left out; the last four count among the sendable ones. `demo_sent` is every open follow-up, as in `deactivation_preview`. `due` is a callback or follow-up due today or overdue in the sender's timezone |
| `send_leads(p_to_user uuid, p_lead_ids uuid[] default null, p_list_id uuid default null, p_note text default null) → jsonb` | owner | **M6 task 1.** `security definer`; returns `{ transfer_id, lead_count }`. Exactly one of ids (1–2,000) or list (`22023`). The receiver must be active and onboarded (`P0002`) and not the sender (`22023`). Other people's leads, sold ones and ones already in a transfer are left out; none left → `55000`. Makes the transfer with its counts and locks the leads. M7 adds the notification |
| `release_transfer(p_transfer_id uuid, p_status transfer_status) → void` | internal, no API role | **M6 task 1.** Unlocks a transfer's leads and closes it as `declined` or `cancelled` |
| `respond_transfer(p_transfer_id uuid, p_accept boolean, p_target_list_id uuid default null) → jsonb` | recipient | **M6 task 2.** `security definer`. Only the receiver (else `P0002`), only while pending (else `55000` with the message `transfer_cancelled` or `transfer_answered`; checked again after locking). **Decline:** `release_transfer(…, 'declined')`, returns null. **Accept:** returns `{ list_id, lead_count }`, where `lead_count` is what really moved. The leads go into a new list (`source = transfer`, `sent_by`, `note`, `transfer_id`) or into `p_target_list_id`, which must be the receiver's own (`P0002`), is refused for a whole-list transfer (`22023`), and gets no label or note. The leads get the new `list_id` and `owner_id` and are unlocked; everything else stays, also `created_at`. A follow-up keeps its **day**: it moves to the start of that day in the receiver's timezone. After a whole list, the old list is deleted if it has no leads left, and its `imports` move to the new one (owner and list); otherwise both stay with the sender. `status_changes` is never touched. If the transfer's leads are all gone (the sender deleted the list while sending it), it is closed as `cancelled` and returns `{ list_id: null, lead_count: 0 }`. Comments mark where M7 adds the notifications and M8 copies the sender's `done` audits |
| `cancel_transfer(p_transfer_id uuid) → void` | sender | **M6 task 1.** Only their own (`P0002`) and only while pending: else `55000` with the message `transfer_cancelled` or `transfer_answered`. Unlocks the leads, sets `cancelled`. **Lock order of every transfer function:** profiles → transfers → lists → leads, each by id |
| `enqueue_audit(p_targets jsonb, p_include_ranking boolean) → setof uuid` | any | `p_targets = [{ url, lead_id?, search_phrase? }]`. Checks the daily limit (non-failed audits created today in the user's timezone) and the ranking permission, skips `none`/`social` leads, inserts `queued` audits. |
| `claim_audit_job() → audits` | service | `for update skip locked` lease on the next runnable job, with a cap of 2 running jobs per owner |
| `dashboard_daily(p_scope text default 'me') → table(day date, dials int, positives int, sales int)` | any active user; `team` = admin | **M4 task 1, changed in M5 task 5.** `stable`. One row per day from the 1st of last month to today, zeros included, in order (at most 62 rows). The last row is today: days are in the **viewer's** timezone, also for `team`. That covers this and last month and this and last week, so the cards, the graph and their comparisons are all worked out from it in `lib/dashboard/period.ts`. `dials` = `is_dial` rows, `positives` = those with `to_status in ('demo_awaiting','pending_payment')`. `sales` = the rows of `sales` with that `sold_on` (a plain day, not moved to the viewer's timezone). Calls and sales are added up per day in their own subqueries, so neither multiplies the other. `me` counts calls with `actor_id = auth.uid()` and sales with `seller_id = auth.uid()`; `team` counts everyone, deactivated users included. Filters `created_at` by an instant, in a separate query per scope, so the two partial indexes on `status_changes`, and the two on `sales`, can be used. `22023` for an unknown scope; `42501` without an active user, or for `team` by a non-admin. |
| `dashboard_callbacks(p_scope text default 'me') → table(today int, overdue int)` | any active user; `team` = admin | **M4 task 1.** `stable`, always one row. `today`: `call_later` leads with `callback_at` today, including times already passed. `overdue`: `callback_at < now()`, on any day, so a callback missed earlier today is in both. "Today" is in each **lead owner's** timezone (§2.5 "Reminders"). Counts only, never lead data. Same errors as `dashboard_daily`. |
| `dashboard_earnings(p_scope text default 'me') → table(earned_month numeric, paid_month numeric, owed_total numeric, revenue_month numeric)` | any active user; `team` = admin | **Applied (M5 task 5).** `stable`, always one row; a sum of nothing is 0, and null means "not for this role". **Caller:** `earned_month` = commission on sales dated this month, `paid_month` = payments dated this month (for sales of any month), `owed_total` = everything not paid yet; `revenue_month` is null, because callers never see sale amounts. **Admin:** `revenue_month` = this month's sale amounts, the admin's own for `me` and everyone's for `team`; `owed_total` = what the whole team is owed, in both scopes; the other two are null. The month is the whole calendar month of today in the viewer's timezone. For a viewer whose timezone is behind the admin's, a sale dated the admin's today can still be tomorrow: it is in these sums at once, and in `dashboard_daily` once that day has started. Same errors as `dashboard_daily`. |
| `admin_user_stats(p_month date, p_user uuid default null) → table(...)` | admin | **Applied (M5 task 6).** `stable`. One row per onboarded user, or only `p_user`'s (no row for an unknown id); active users first, then by username. `user_id, username, email, role, is_active, deactivated_at, audit_daily_limit, ranking_check_allowed`; for the month `dials, positives, sales, earned, lost, lost_reasons`; all-time `paid, owed`; now `follow_ups_due` (due or overdue). `p_month` is any day of the month (null → `22023`), and months are whole months in the **admin's** timezone. Dials, positives and Lost count the user's own dials only, so the admin's Lost on a caller's lead counts for nobody. `lost_reasons` is `{ reason: count }`, with the key `none` for Lost without a reason. The admin's own money columns are 0; the app shows "–". Each table is added up in its own subquery, so joins can't multiply rows. Replaces the earlier `admin_list_users`. |
| `admin_update_user_settings(p_user uuid, p_audit_daily_limit int, p_ranking_allowed boolean) → void` | admin | **Applied (M5 task 6).** Sets both values. The limit is 0 to 1000; a limit outside that or a null is `22023`, an unknown user `P0002`. Called by the Audit settings on the user's page (M5 task 7). |
| `deactivation_preview(p_user uuid) → jsonb` | admin | **M5 task 8.** `stable`. `{ lists, leads, demo_awaiting, demo_sent, pending_payment, call_later, owed }`. `demo_sent` is every open follow-up, also after a No answer, as in the queue. Like the next two it works only on callers who finished onboarding: `P0002` for an unknown user or one without a username, `22023` for an admin. |
| `deactivate_user(p_user uuid, p_leads_action text) → void` | admin | **M5 task 8, changed in M6 task 1.** One transaction. First, every pending transfer to or from the user is cancelled and its leads unlocked. **`move`:** the lists get the admin as owner and the name "[username] – [name]" (cut to 100 characters), then their leads and imports follow. A follow-up keeps its **day**: it is moved to the start of that day in the admin's timezone. **`delete`:** the lists go, with their leads, and all the user's imports. Any other action is `22023`. Then `is_active = false`, `deactivated_at = now()`; `55000` if already inactive. Calls, sales, commissions and payments are never touched. Locks the profile (`for no key update`), then the transfers, then the lists in id order, like `merge_lists`. The Server Action also bans the auth user. |
| `reactivate_user(p_user uuid) → void` | admin | **M5 task 8.** `is_active = true`, `deactivated_at = null`; `55000` if already active. The leads don't come back. The Server Action lifts the ban first. |
| `morning_email_recipients(p_now timestamptz default now()) → table(user_id, email, username, timezone, local_day, overdue_total, overdue, callbacks_total, callbacks, follow_ups_total, follow_ups, queue_demo, queue_payment)` | service | **Applied (M7 task 2).** `stable`. One row per user who gets the morning email now: active, onboarded, the switch on, the local clock says 08:xx, no email on that local day yet, and something to list. The sections follow §2.5 "Reminders", on the user's **own** leads only: `overdue` (callbacks that have passed, also earlier today, and overdue follow-ups), `callbacks` (the rest of today), `follow_ups` (due, not overdue). Each has its total and a jsonb array of the first 10, oldest first: `{ lead_id, list_id, company, phone, kind: "callback" \| "follow_up", at }`. `queue_demo` / `queue_payment` are the leads in Demo awaiting and Pending payment (the same ones as the sidebar's number); null for a caller, and for an admin reason enough for an email. `p_now` is for the tests |
| `mark_morning_email_sent(p_user uuid, p_day date) → void` | service | **Applied (M7 task 2).** Sets `last_morning_email_on`. Called after Resend took the email, with the `local_day` from above |

---

## 7. Scheduled jobs (`pg_cron`)

| Job name | Schedule | Command |
| --- | --- | --- |
| `notifications-cleanup` | `30 3 * * *` (UTC) | **Applied (M7 task 1).** `delete from public.notifications where created_at < now() - interval '90 days'` |
| `audit-worker-tick` | `* * * * *` | `net.http_post` to `{app_url}/api/audits/worker` with `Authorization: Bearer {cron_secret}`, both read from `vault.decrypted_secrets` |
| `morning-email` | `0,15 * * * *` | **Not scheduled yet**: the owner runs `supabase/setup/morning_email_cron.sql` at go-live. `net.http_post` to `{app_url}/api/cron/morning-email` (same auth, 60 s timeout). The run at :15 only catches what failed at :00 |

---

## 8. Seed / one-time setup

1. Supabase Auth settings, URL configuration and email templates: follow [supabase/templates/README.md](../supabase/templates/README.md) (sign-up off, secure email change off, min password 8, 24 h links, redirect URLs, the three templates), and custom SMTP through Resend (§4 there, M7).
2. Create the owner's account (Supabase dashboard → Authentication → Users → Add user → Create new user, with "Auto confirm" on; this works while public sign-up is off). The trigger creates the `profiles` row; the M0 migration also backfilled any users created before it. Then:
   `update public.profiles set role = 'admin', username = '<username>' where id = '<owner auth uid>';`
3. At go-live, when the app has its live address: run [supabase/setup/morning_email_cron.sql](../supabase/setup/morning_email_cron.sql) with the two values filled in (in the SQL editor only, never in the file). It stores `app_url` and `cron_secret` in Vault and schedules `morning-email`. It can be run again when a value changes. `notifications-cleanup` is scheduled by its migration.

---

## 9. Migration log

Append one row per applied migration (newest last).

| # | File | Applied | Summary |
| --- | --- | --- | --- |
| 1 | `20261211153838_base.sql` | 2026-12-11 | M0: `citext`; all enums (§1); `set_updated_at()`; `profiles` (§2.1) with RLS (read: authenticated; update: own row, column grants on `username`, `timezone`, `report_language`, `morning_email_enabled` only; nothing for `anon`); `is_admin()`; `handle_new_user()` + `on_auth_user_created`; backfill of existing auth users |
| 2 | `20261211153847_is_admin_security_invoker.sql` | 2026-12-11 | `is_admin()` → `security invoker` (advisor lint 0029) |
| 3 | `20261211162418_invites.sql` | 2026-12-11 | M1: `invites` (§2.2) with RLS (admin only, all four commands; nothing for `anon`), partial unique index on pending emails, FK indexes, `updated_at` trigger; `handle_profile_onboarded()` + `on_profile_onboarded` on `profiles` (§5); `profiles_check_timezone()` trigger (§2.1). Advisors: only "unused index" (new table) and "leaked password protection" (a dashboard Auth setting) |
| 4 | `20261211174507_lists_leads.sql` | 2026-12-11 | M2 task 1: `lists` (§2.3) and `leads` (§2.5) with all columns, the five status checks, indexes, `set_updated_at` triggers, `leads_classify_guard`; RLS per §4 with column grants (lists: insert `name, owner_id, source`, update `name`; leads: no status, counter, follow-up or transfer columns); `list_summaries` view (`security_invoker`). `transfer_id` and `pending_transfer_id` have no FK until M6. Advisors: only "unused index" (new tables), `multiple_permissive_policies` on `leads` SELECT (owner + admin policies, by design) and the two Auth settings from M1. RLS script: `supabase/tests/m2_task1_lists_leads_rls.sql` |
| 5 | `20261211181728_imports.sql` | 2026-12-11 | M2 task 3: `imports` (§2.4) with RLS (owner select/delete; no insert/update grants; nothing for `anon`), checks and indexes; `find_duplicates` and `import_leads` (§6), both `security definer`, `search_path = ''`, `execute` for `authenticated` only. Advisors: lint 0029 (signed-in users can execute a security-definer function) for both RPCs, which is intended (they are the import API and check `auth.uid()` themselves), plus the earlier "unused index", `multiple_permissive_policies` and Auth-setting notices. RLS script: `supabase/tests/m2_task3_imports_rls.sql` |
| 6 | `20261211182607_import_leads_keep_file_order.sql` | 2026-12-11 | M2 task 3 follow-up: `import_leads` sets `created_at = now() + n µs` per row, so imported leads keep the file's order (they all shared one timestamp before). Same signature and grants. Advisors unchanged |
| 7 | `20261211190000_merge_lists.sql` | 2026-12-11 | M2 task 4: `merge_lists` (§6), `security definer`, `search_path = ''`, `execute` for `authenticated` only. Applied by the owner in the SQL editor (the MCP apply was declined), so it has no row in `supabase_migrations.schema_migrations` unless one is inserted by hand. Advisors: lint 0029 for `merge_lists` (intended, like the other RPCs) plus the earlier notices. RLS script: `supabase/tests/m2_task4_merge_export_rls.sql` |
| 8 | `20261211200000_leads_search_key.sql` | 2026-12-11 | M3 task 1: generated column `leads.search_key` (§2.5). No new policies or write grants; the existing `leads` policies apply. Applied by the owner in the SQL editor, who also inserted its history row. Advisors: nothing new. RLS script: `supabase/tests/m3_task1_leads_search_rls.sql` (all PASS) |
| 9 | `20261212100000_delete_leads.sql` | 2026-12-11 | M3 task 2: `delete_leads` (§6, `security invoker`, returns the deleted ids) and check `leads_notes_length` (§2.5). The history row was recorded by the owner as version `20261212100000`, so the file was renamed from the `20261211210000` it was first written as. Applied by the owner in the SQL editor. Advisors: nothing new (an invoker function isn't flagged by lint 0029). RLS script: `supabase/tests/m3_task2_delete_leads_rls.sql` |
| 10 | `20261212120000_status_changes.sql` | 2026-12-12 | M3 task 3: table `status_changes` (§2.6; RLS on, actor or admin can read, `authenticated` has SELECT only) and the RPCs `set_lead_status` and `undo_status_change` (§6), both `security definer`, `search_path = ''`, `execute` for `authenticated` only. Applied by the owner in the SQL editor; checked afterwards through MCP (read only). The owner inserted the history row (version `20261212120000`) afterwards; confirmed through MCP. Advisors: lint 0029 for the two RPCs (intended, like the other RPCs) plus "unused index" notices on the new table's indexes. RLS script: `supabase/tests/m3_task3_status_changes_rls.sql` (about 100 checks; all PASS on a local PGlite copy. The owner's run on the real database passed every line except one check that was wrong, not the app: "Admin sees the log of every user" counted all actors, and the real database has the owner's own rows too. Fixed to count only the script's three users; re-run to confirm) |
| 11 | `20261212150000_dashboard.sql` | 2026-12-13 | M4 task 1: `dashboard_daily` and `dashboard_callbacks` (§6), both `stable security definer`, `search_path = ''`, `execute` for `authenticated` only. They replace the planned `dashboard_cards` and `dashboard_series`. No table changes. The file inserts its own history row. RLS script: `supabase/tests/m4_task1_dashboard_rls.sql` (33 checks, all PASS on the real database). Applied by the owner in the SQL editor; checked afterwards through MCP (read only). Advisors: lint 0029 for the two functions (intended, like the other RPCs), nothing else new. Test data: `supabase/tests/m4_seed.sql`, removed with `m4_seed_cleanup.sql` |
| 12 | `20261213100000_sales.sql` | 2026-12-13 | M5 task 1: tables `sales`, `commissions`, `commission_payments` (§2.7–2.9; RLS on, one select policy each, `authenticated` has SELECT only), trigger `payments_not_exceed` (§5), views `commission_balances` and `sales_overview` (§3, both `security_invoker`), and the functions `mark_sold`, `update_sale`, `cancel_sale`, `record_commission_payment`, `update_commission_payment`, `delete_commission_payment`, `pay_all_commissions` (all `security definer`), `sales_totals` (`security invoker`) and four internal helpers (§6). `undo_status_change` is replaced: it refuses a change to Sold. The file inserts its own history row. RLS script: `supabase/tests/m5_task1_sales_rls.sql` (64 checks, all PASS on the real database). Applied by the owner in the SQL editor; checked afterwards through MCP (read only). Advisors: lint 0029 for the seven new definer functions (intended, like the other RPCs), and "unused index" for two new foreign-key indexes (expected on new tables). Test data: `supabase/tests/m5_seed.sql`, removed with `m5_seed_cleanup.sql` |
| 13 | `20261213110000_admin_queue.sql` | 2026-12-13 | M5 task 3: `set_lead_status` is replaced (§6; same signature and grants). On a caller's lead the admin can now set `lost` as well as `demo_sent`, but only while the lead is in the queue or has an open follow-up, and the caller's notes and contact details stay untouched. No table changes; the generated types didn't change. The file inserts its own history row. RLS script: `supabase/tests/m5_task3_admin_queue_rls.sql` (28 checks). In `m3_task3_status_changes_rls.sql` one check changed and one was added. Both scripts are all PASS on the real database. Applied by the owner in the SQL editor; checked afterwards through MCP (read only). Advisors: nothing new |
| 14 | `20261213120000_dashboard_sales.sql` | 2026-12-13 | M5 task 5: `dashboard_daily` is replaced (§6; same signature and grants) and now counts sales; new function `dashboard_earnings` (§6), `stable security definer`, `search_path = ''`, `execute` for `authenticated` only. No table changes. The file inserts its own history row. RLS script: `supabase/tests/m5_task5_dashboard_sales_rls.sql` (35 checks); one check in `m4_task1_dashboard_rls.sql` was reworded. Both scripts are all PASS on the real database. Applied by the owner in the SQL editor; checked afterwards through MCP (read only). Advisors: lint 0029 for the new function (intended, like the other RPCs), nothing else new |
| 15 | `20261213130000_admin_users.sql` | 2026-12-13 | M5 task 6: new functions `admin_user_stats` and `admin_update_user_settings` (§6), both `security definer`, `search_path = ''`, `execute` for `authenticated` only. No table changes. The file inserts its own history row. RLS script: `supabase/tests/m5_task6_admin_users_rls.sql` (45 checks), all PASS on the real database. Applied by the owner in the SQL editor; checked afterwards through MCP (read only). Advisors: lint 0029 for the two new functions (intended, like the other RPCs), nothing else new |
| 16 | `20261213140000_deactivate_user.sql` | 2026-12-13 | M5 task 8: new functions `deactivation_preview`, `deactivate_user` and `reactivate_user` (§6), all `security definer`, `search_path = ''`, `execute` for `authenticated` only. No table changes. The file inserts its own history row. RLS script: `supabase/tests/m5_task8_deactivate_rls.sql` (39 checks), all PASS on the real database. Applied by the owner in the SQL editor; checked afterwards through MCP (read only). Advisors: lint 0029 for the three new functions (intended, like the other RPCs), nothing else new |
| 17 | `20261214100000_transfers.sql` | 2026-12-14 | M6 task 1: table `transfers` (§2.10; RLS on, one select policy, `authenticated` has SELECT only), the foreign keys `leads.pending_transfer_id` and `lists.transfer_id` with their indexes, and the functions `send_preview` (`security invoker`), `send_leads`, `cancel_transfer` (`security definer`, `execute` for `authenticated` only) and `release_transfer` (internal). `deactivate_user` is replaced (same signature and grants): it cancels the user's pending transfers first. The file inserts its own history row. RLS script: `supabase/tests/m6_task1_transfers_rls.sql` (72 checks), all PASS on the real database. Seven older scripts (`m2_task1`, `m2_task3`, `m2_task4`, `m3_task2`, `m3_task3`, `m5_task1`, `m5_task3`) now insert a transfer before they lock a lead, because of the new foreign key; they and `m5_task8_deactivate_rls.sql` are all PASS too. Applied by the owner in the SQL editor; checked afterwards through MCP (read only). Advisors: lint 0029 for `send_leads` and `cancel_transfer` (intended, like the other RPCs) and "unused index" notices for three new indexes, nothing else new. Test data: `supabase/tests/m6_seed.sql`, removed with `m6_seed_cleanup.sql` |
| 18 | `20261214110000_respond_transfer.sql` | 2026-12-14 | M6 task 2: new function `respond_transfer` (§6), `security definer`, `search_path = ''`, `execute` for `authenticated` only. No table changes. The file inserts its own history row. RLS script: `supabase/tests/m6_task2_respond_rls.sql` (54 checks), all PASS on the real database. All 14 RLS scripts (M2–M6, 590 checks) were also run against a local database built from the 18 migrations: all PASS. Applied by the owner in the SQL editor; checked afterwards through MCP (read only). Advisors: lint 0029 for the new function (intended, like the other RPCs), nothing else new |
| 19 | `20261214120000_notifications.sql` | 2026-12-14 | M7 task 1: `notification_type` is recreated with three more values (no column used it); table `notifications` (§2.11; RLS on, own rows only, `authenticated` has SELECT and UPDATE of `read_at`), added to the `supabase_realtime` publication; `add_notification`, `notify_status_change` and `notify_transfer` (internal, no API role) with three triggers (§5). `mark_sold`, `cancel_sale`, `record_commission_payment` and `pay_all_commissions` are replaced (same signatures and grants) and now write a notification. Installs `pg_cron` and schedules `notifications-cleanup` (§7). The file inserts its own history row. RLS script: `supabase/tests/m7_task1_notifications_rls.sql` (73 checks). It and the older `m3_task3`, `m5_task1`, `m5_task3`, `m5_task8`, `m6_task1` and `m6_task2` scripts are all PASS on a local database built from the 19 migrations; the owner ran them on the real one and reported no failures. Applied by the owner in the SQL editor; checked afterwards through MCP (read only). Advisors: nothing new. Test data: `supabase/tests/m7_seed.sql`, removed with `m7_seed_cleanup.sql` |
| 20 | `20261214130000_morning_email.sql` | 2026-12-14 | M7 task 2: installs `pg_net` (schema `extensions`); new functions `morning_email_recipients` and `mark_morning_email_sent` (§6), both `security definer`, `search_path = ''`, `execute` for `service_role` only. No table changes, and no job: that is made at go-live (§7). The file inserts its own history row. RLS script: `supabase/tests/m7_task2_morning_email.sql` (46 checks), all PASS on a local database built from the 20 migrations; the owner ran it on the real one and reported no failures. Applied by the owner in the SQL editor; checked afterwards through MCP (read only). Advisors: nothing new. Test leads: `supabase/tests/m7_email_seed.sql`, removed with `m7_seed_cleanup.sql` |
