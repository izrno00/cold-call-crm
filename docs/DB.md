# CallScan: Database Schema (Supabase Postgres)

Last updated: 2026-12-11
Status: **partly applied.** M0 created all enums, `profiles`, `set_updated_at()`, `is_admin()` and the signup trigger. M1 added `invites`, the onboarding trigger and the timezone guard. M2 task 1 added `lists`, `leads`, the `list_summaries` view and the `leads_classify_guard` trigger. M2 task 3 added `imports`, `find_duplicates` and `import_leads`. M2 task 4 added `merge_lists`. Other tables arrive with their milestones. Each migration that implements part of this design must update the relevant section and append to the [Migration log](#9-migration-log).

Read with [PRD.md](PRD.md) (the business rules referenced as §x) and [Tech.md](Tech.md) (the migration workflow).

Conventions:
- Primary keys are `uuid default gen_random_uuid()`, except `status_changes`, which uses `bigint generated always as identity` because it's a high-volume log.
- Every table has `created_at timestamptz not null default now()`. Mutable tables also have `updated_at`, maintained by the `set_updated_at()` trigger.
- Money is `numeric(12,2)` with `currency char(3) not null default 'EUR'`.
- All timestamps are `timestamptz` (UTC). The user's timezone is in `profiles.timezone`.
- RLS is **enabled on every table**. Policies use `(select auth.uid())` (wrapped in a sub-select for performance) and `public.is_admin()`.
- Anything multi-step or permission-sensitive is done by a `security definer` function with `set search_path = ''`, which validates `auth.uid()` and the role itself.
- `anon` gets no access to any table or function.

Extensions: `pgcrypto` (installed), `citext` (installed in M0, schema `extensions`; usernames, emails), `pg_cron` and `pg_net` (scheduling; installed in M7/M8 when first used), `supabase_vault` (installed, secrets for cron).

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
| `notification_type` | `demo_sent`, `sold`, `payment_recorded`, `transfer_received`, `transfer_accepted`, `transfer_declined`, `audit_finished`, `audit_failed` |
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
| `last_morning_email_on` | date | Prevents duplicate morning emails |
| `audit_daily_limit` | int | default 10, check ≥ 0. Set by the admin. |
| `ranking_check_allowed` | boolean | default false. Set by the admin. |
| `created_at`, `updated_at` | timestamptz | |

Column privileges: `authenticated` may update only `username`, `timezone`, `report_language` and `morning_email_enabled` (plus `last_morning_email_on`, written by the service role). Role, active state and audit settings change only through admin RPCs.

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
| `transfer_id` | uuid, null | The transfer that created this list. **No FK yet**: `transfers` arrives in M6, which adds `lists.transfer_id → transfers`. |
| `created_at`, `updated_at` | timestamptz | |

Indexes: `(owner_id, created_at desc)`, `(sent_by) where sent_by is not null`.

Column privileges: `authenticated` may insert only `name`, `owner_id` and `source`, and update only `name`. A direct insert must be `source = 'manual'` with no `sent_by` or `transfer_id` (policy); imports, merges and transfers go through RPCs.

### 2.4 `imports`
**Applied** (M2 task 3, migration 5). One row per CSV import. Keeps the skipped rows so the user can view them later (PRD §7.2). Written only by `import_leads`.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `owner_id` | uuid FK → profiles | on delete cascade |
| `list_id` | uuid FK → lists, on delete set null | The list the leads went into. `merge_lists` moves it to the merged list, so the skipped rows stay viewable there. |
| `file_name` | text | 1–255 characters |
| `total_rows`, `imported_count`, `duplicate_count`, `invalid_count` | int | `total_rows` ≤ 2000. `invalid_count` = no_phone + no_name + closed. Unticked rows = `total_rows − imported − duplicate − invalid`. |
| `skipped_rows` | jsonb | `[{ row: n, reason: 'duplicate'|'no_phone'|'no_name'|'closed'|'unticked', match?, data: {...} }]`. `match` is `{list, username}` for a lead already in the team's lists, or `{row}` for an earlier row of the same file. `data` is the row's template columns as read from the file (plus `working_hours_csv_compatible`). |
| `created_at` | timestamptz | |

Checks: the file name length, counts ≥ 0 that add up to at most `total_rows`, and `skipped_rows` is an array. Indexes: `(list_id, created_at desc)`, `(owner_id)`.

Column privileges: `authenticated` has `select` and `delete` only; no direct insert or update.

### 2.5 `leads`
**Applied** (M2 task 1, migration 4), with all columns from the start so M3 needs no ALTER.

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
| `follow_up_at` | timestamptz | `demo_sent_at + 2 days`. Cleared by the next caller pick. |
| **Counters** (maintained by RPCs) | | |
| `call_count` | int | default 0 |
| `last_call_at` | timestamptz | |
| `last_call_status` | lead_status | |
| **Other** | | |
| `notes` | text | A single free-text note |
| `pending_transfer_id` | uuid, null | The lead is locked while this is set. **No FK yet**: M6 adds `leads.pending_transfer_id → transfers`. |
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

Also: `company` must not be blank, and `google_rating` must be between 0 and 5. Insert grants additionally include `working_hours`, `google_rating`, `google_reviews`; update grants are the same list without `list_id`/`owner_id`.

Column privileges: `authenticated` may insert or update only the editable fields: `company`, `phone`, `phone_normalized`, `website_*`, `booking_url`, `type`, `city`, `country`, `google_url`, `owner_name`, `email`, `facebook_url`, `instagram_url`, `notes`, and `list_id`/`owner_id` on insert. **Status, counters, follow-up and transfer columns change only through the RPCs.**

### 2.6 `status_changes`: the dial log
Every status change, made by a caller or the admin. Dials = rows where `is_dial`. **Rows survive lead or list deletion and transfers.**

| Column | Type | Notes |
| --- | --- | --- |
| `id` | bigint identity PK | |
| `lead_id` | uuid FK → leads, on delete set null | |
| `company` | text | Snapshot for Recent activity after deletion |
| `actor_id` | uuid FK → profiles | The user who picked the status (gets the dial) |
| `from_status` | lead_status | |
| `to_status` | lead_status | |
| `is_dial` | boolean | true for caller picks, false for `demo_sent` / `sold` |
| `lost_reason` | lost_reason | Copied for stats |
| `previous` | jsonb | Snapshot of the lead's status fields before the change (for undo) |
| `created_at` | timestamptz | |

Indexes:
- `(actor_id, created_at desc) where is_dial`
- `(lead_id, created_at desc)`
- `(created_at) where is_dial` (team stats)

A **positive answer** is `is_dial and to_status in ('demo_awaiting','pending_payment')`.

### 2.7 `sales` (admin-only)
| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `lead_id` | uuid FK → leads, on delete set null | Unique where not null |
| `company` | text | Snapshot |
| `seller_id` | uuid FK → profiles | The lead's owner at the time of sale (credited with the sale) |
| `sold_by` | uuid FK → profiles | The admin |
| `sale_amount` | numeric(12,2) | **Visible to the admin only** |
| `currency` | char(3) | `EUR` |
| `sold_at` | timestamptz | "Sales this month" counts by this |
| `note` | text | |
| `created_at`, `updated_at` | timestamptz | |

Index: `(seller_id, sold_at)`, `(sold_at)`.

### 2.8 `commissions`
One per sale whose seller isn't the admin. Readable by the seller. It holds denormalized `company` and `sold_at`, so callers never need to read `sales`.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `sale_id` | uuid FK → sales, unique, on delete restrict | |
| `user_id` | uuid FK → profiles | The caller |
| `company` | text | Snapshot |
| `sold_at` | timestamptz | Copied from the sale |
| `amount` | numeric(12,2) | check > 0 |
| `currency` | char(3) | |
| `created_at`, `updated_at` | timestamptz | |

### 2.9 `commission_payments`
| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `commission_id` | uuid FK → commissions, on delete cascade | |
| `user_id` | uuid FK → profiles | Denormalized for RLS |
| `amount` | numeric(12,2) | check > 0 |
| `paid_at` | date | |
| `note` | text | |
| `created_by` | uuid FK → profiles | The admin |
| `created_at` | timestamptz | |

A trigger stops payments from exceeding the commission amount.

### 2.10 `transfers` and `transfer_items`
`transfers`:

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `from_user`, `to_user` | uuid FK → profiles | check `from_user <> to_user` |
| `status` | transfer_status | default `pending` |
| `note` | text | Optional note from the sender |
| `list_name` | text | The name the recipient's new list will get |
| `source_list_id` | uuid FK → lists, on delete set null | Set when a whole list is sent |
| `lead_count` | int | |
| `result_list_id` | uuid FK → lists, null | Set on accept |
| `created_at`, `responded_at` | timestamptz | |

`transfer_items`: `transfer_id` FK (cascade), `lead_id` FK → leads (cascade), `original_list_id` uuid. PK `(transfer_id, lead_id)`.

Index: `transfers(to_user) where status = 'pending'`, `transfers(from_user) where status = 'pending'`.

### 2.11 `notifications`
| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | |
| `user_id` | uuid FK → profiles | The recipient |
| `type` | notification_type | |
| `title` | text | |
| `body` | text | |
| `link` | text | In-app path to open |
| `lead_id` | uuid FK → leads, on delete set null | |
| `data` | jsonb | e.g. `{ demo_link }` |
| `read_at` | timestamptz | |
| `created_at` | timestamptz | |

Index: `(user_id, created_at desc)`, `(user_id) where read_at is null`. Added to the `supabase_realtime` publication.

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
| `commission_balances` | Per commission: `id, user_id, sale_id, company, sold_at, amount, currency, paid = coalesce(sum(payments.amount),0), owed = amount - paid` | `security_invoker = true`, so the RLS of the underlying tables applies |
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
| `status_changes` | `actor_id = auth.uid()`; admin all | through RPCs only | — | through `undo_status_change` only |
| `sales` | **admin only** | through `mark_sold` | admin | admin (through `set_lead_status` when un-selling) |
| `commissions` | `user_id = auth.uid()`; admin | through `mark_sold` | admin | admin (no payments) |
| `commission_payments` | `user_id = auth.uid()`; admin | through `record_commission_payment` | admin | admin |
| `transfers` | `from_user` or `to_user` = me | through `send_leads` | through RPCs | — |
| `transfer_items` | through the parent transfer | through RPCs | — | — |
| `notifications` | `user_id = auth.uid()` | security-definer functions only | own (`read_at` only) | own |
| `audits` | owner | through `enqueue_audit` | service role (worker) | owner |

The admin's read policy on `leads` gives the queue, follow-up overview and sold views. The admin still **cannot** write to another user's leads except through `set_lead_status` (Demo sent, or any status on a Sold lead) and `mark_sold`.

---

## 5. Triggers

| Trigger | Table | Purpose |
| --- | --- | --- |
| `on_auth_user_created` | `auth.users` after insert | Calls `handle_new_user()` (security definer, not executable by API roles): inserts a `profiles` row. Note: for invites this fires when the invite is **sent**, not accepted. |
| `on_profile_onboarded` | `profiles` after update of `username`, when `old.username is null and new.username is not null` | Calls `handle_profile_onboarded()` (security definer, `search_path = ''`, not executable by API roles): sets the pending invite with `user_id = new.id` to `accepted`, `accepted_at = now()`. **Replaces** the earlier plan to do this in `handle_new_user`. |
| `profiles_check_timezone` | `profiles` before insert or update of `timezone` | Rejects names not in `pg_timezone_names` (`22023`) |
| `set_updated_at` | All tables with `updated_at` | Sets `updated_at = now()` |
| `leads_classify_guard` | `leads` before insert/update | **Applied (M2 task 1).** Clears `lost_reason` if the status isn't `lost`, and sets `owner_id` to the list's owner. Security invoker: a list the caller can't see reads as missing and the write fails with `42501` "List not found". |
| `payments_not_exceed` | `commission_payments` before insert/update | Rejects payments whose total would exceed `commissions.amount` |

---

## 6. Functions (RPC)

All are `security definer`, `set search_path = ''`, with `execute` revoked from `public` and `anon`. "Admin" means the function raises an error unless `is_admin()`. "Service" means `execute` is granted only to `service_role`.

| Function | Who | Purpose |
| --- | --- | --- |
| `is_admin() → boolean` | any | Role check used by policies. **Exception to the definer rule above:** `security invoker` (see §4). |
| `set_lead_status(p_lead_id uuid, p_status lead_status, p_details jsonb) → bigint` | owner / admin | **The only way to change a status.** It checks ownership, the role rules from PRD §4.1 (callers can't set or leave `sold`, can't set `demo_sent`) and the lock state. It merges the `p_details` fields (callback_at, demo_channel, demo_contact, demo_link, demo_note, agreed_price, lost_reason), saves a `previous` snapshot and inserts a `status_changes` row (`is_dial` = the actor is the owner and the status isn't admin-only). For dials it updates `call_count`, `last_call_*` and clears `follow_up_at`. For `demo_sent` it sets `demo_sent_at = now()`, sets `follow_up_at = now() + 2 days` and notifies the owner. When moving away from `sold` (admin) it deletes the sale and commission, and fails if payments exist. Returns the change id for Undo. |
| `undo_status_change(p_change_id bigint) → void` | the actor | Allowed only if it's the actor's own **latest** change on that lead and `created_at > now() - interval '15 seconds'`. Restores `previous`, recomputes the counters, deletes the row. |
| `mark_sold(p_lead_id uuid, p_sale_amount numeric, p_commission numeric, p_sold_at timestamptz, p_note text) → uuid` | admin | Sets the status to `sold` (a non-dial status change), inserts the `sales` row and, if the owner isn't the admin, a `commissions` row (`p_commission` required in that case), and notifies the owner. |
| `record_commission_payment(p_commission_id uuid, p_amount numeric, p_paid_at date, p_note text) → uuid` | admin | Inserts the payment and notifies the caller |
| `find_duplicates(p_place_ids text[], p_phones text[]) → table(key text, kind text, list_name text, owner_username text)` | any active user | **Applied (M2 task 3).** A team-wide duplicate check that returns only the match info, never lead data: one row per matched key (`kind` = `place_id` or `phone`), preferring the caller's own lead, then the newest. At most 2,000 keys of each kind (`22023`). |
| `import_leads(p_target jsonb, p_file_name text, p_rows jsonb, p_skipped jsonb, p_total int) → jsonb` | any active user | **Applied (M2 task 3).** `p_target` is `{"mode":"new","name":…}` (creates a `source = import` list) or `{"mode":"existing","list_id":…}` (the caller's own list, locked `for update`; `42501` if not theirs, `55000` if it has a lead in a pending transfer). Inserts only the template fields from `p_rows` (`jsonb_to_recordset`; status, counters and owner can't be passed), with `owner_id = auth.uid()`, status `new` and `created_at = now() + n µs` so leads keep the file's row order. Inserts the `imports` row with counts from the `p_skipped` reasons. Checks: `p_rows + p_skipped = p_total ≤ 2000`, known skip reasons, a non-blank file name and list name (`22023`). One transaction. Returns `{ list_id, import_id }`. The Server Action re-maps and re-checks every row before calling it. |
| `merge_lists(p_list_ids uuid[], p_name text) → uuid` | owner (any active user, own lists) | **Applied (M2 task 4).** Takes 2–100 distinct list ids (nulls and repeats dropped, else `22023`) and a 1–100-character name (trimmed, `22023`). Locks the lists `for update` in id order; `42501` unless every id is the caller's list, `55000` if any has a lead in a pending transfer. Creates the new list (`source = merge`, no `sent_by`/`note`/`transfer_id`), moves the leads (`list_id`; statuses, counters and `created_at` are kept), moves `imports.list_id`, deletes the source lists. One transaction. Returns the new list id. |
| `send_leads(p_to_user uuid, p_lead_ids uuid[], p_note text, p_source_list_id uuid) → uuid` | owner | Creates the transfer and items, locks the leads, notifies the recipient |
| `respond_transfer(p_transfer_id uuid, p_accept boolean) → uuid` | recipient | **Accept:** creates the recipient's list (`source = transfer`, `sent_by`, `note`), moves the leads (`list_id`, `owner_id`), unlocks them, copies the sender's `done` audits for those domains to the recipient, deletes the source list if it's now empty, and notifies the sender. **Decline:** unlocks the leads and notifies the sender. |
| `cancel_transfer(p_transfer_id uuid) → void` | sender | Unlocks the leads, sets `cancelled` |
| `enqueue_audit(p_targets jsonb, p_include_ranking boolean) → setof uuid` | any | `p_targets = [{ url, lead_id?, search_phrase? }]`. Checks the daily limit (non-failed audits created today in the user's timezone) and the ranking permission, skips `none`/`social` leads, inserts `queued` audits. |
| `claim_audit_job() → audits` | service | `for update skip locked` lease on the next runnable job, with a cap of 2 running jobs per owner |
| `dashboard_cards(p_scope text) → jsonb` | any; `team` = admin | Dials this month, positive answers, sales this month, callbacks today (not yet called), earnings summary |
| `dashboard_series(p_metric text, p_period text, p_scope text) → table(day int, current_total int, previous_total int)` | any; `team` = admin | Cumulative daily series for the current and previous period, in the user's timezone, weeks starting Monday |
| `admin_list_users() → table(...)` | admin | Profiles joined with `auth.users.email`, last sign-in, active state |
| `admin_user_stats(p_month date) → table(...)` | admin | Per user: dials, positives, sales, commission earned/paid/owed, open follow-ups, Lost-reason counts |
| `admin_update_user_settings(p_user uuid, p_audit_daily_limit int, p_ranking_allowed boolean) → void` | admin | |
| `deactivate_user(p_user uuid, p_leads_action text) → void` | admin | `move` (to the admin, with lists renamed "[username] – [name]") or `delete`. Cancels pending transfers and sets `is_active = false`. The Server Action also bans the auth user. |
| `morning_email_recipients() → table(user_id, email, timezone, items jsonb)` | service | Users whose local time is 08:xx, who have the email enabled, haven't been emailed today, and have something to list |

---

## 7. Scheduled jobs (`pg_cron`)

| Job name | Schedule | Command |
| --- | --- | --- |
| `audit-worker-tick` | `* * * * *` | `net.http_post` to `{app_url}/api/audits/worker` with `Authorization: Bearer {cron_secret}`, both read from `vault.decrypted_secrets` |
| `morning-email` | `0 * * * *` | `net.http_post` to `{app_url}/api/cron/morning-email` (same auth) |

---

## 8. Seed / one-time setup

1. Supabase Auth settings, URL configuration and email templates: follow [supabase/templates/README.md](../supabase/templates/README.md) (sign-up off, secure email change off, min password 8, 24 h links, redirect URLs, the three templates). SMTP (Resend) comes in M7.
2. Create the owner's account (Supabase dashboard → Authentication → Users → Add user → Create new user, with "Auto confirm" on; this works while public sign-up is off). The trigger creates the `profiles` row; the M0 migration also backfilled any users created before it. Then:
   `update public.profiles set role = 'admin', username = '<username>' where id = '<owner auth uid>';`
3. Store the Vault secrets `app_url` and `cron_secret`. Schedule the cron jobs.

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
