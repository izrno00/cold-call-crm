# M7: Notifications and email — implementation plan (3 tasks, one agent each)

## Status

One agent session per task. Each starts when the owner says so.

- [x] **Task 1:** Notifications table, and the bell with live updates
- [x] **Task 2:** Morning summary email
- [x] **Task 3:** Auth emails through Resend, a Continue page for email links, and the go-live checklist

Task 2 needs task 1 (its links open a lead with `?lead=`). Task 3 needs neither and can run at any time.

### Deviations from the plan
_(each task adds its own here)_

**Task 1**
- `LeadsView` gets `openLead: { id } | null` instead of `openLeadId`. A new object for every load lets the same link work again.
- `?lead=` is dropped with `router.replace`, not `history.replaceState`. With `replaceState`, the second click on the same link opened nothing.
- `agreed_price` in `queue_new` is only set for Pending payment, because a lead can still hold the price of an earlier deal.
- `whole_list` of an accepted or declined transfer is copied from the receiver's notification. Accepting can delete the list before the trigger runs.
- The bell also reloads when it is opened, so a lead that was just sent on loses its link. That change alone sends no event.
- **For task 2:** build the email's lead links with `leadHref(listId, leadId)` from `lib/leads/view.ts`, and due days with `shortDayIn` from `lib/leads/reminder.ts`.
- **For browser checks:** `next dev` blocks its own scripts on `127.0.0.1`, so the page shows but nothing reacts. Use `npm run build` and `npx next start -p <port>` for the second account; both sign-ins carry over to another port.
- "Offline and back online" was checked by cutting the bell's socket and requests in the page, not by unplugging the network.
- The test data is still in the database. Run `m7_seed_cleanup.sql` at the end of M7, or earlier if it gets in the way.

**Task 2**
- New file `supabase/tests/m7_email_seed.sql`: overdue, today's and due leads for the admin and `test.invite`. `m7_seed_cleanup.sql` removes them too.
- The database functions were checked on a local PGlite copy before the owner ran them, and the route with a production build against stand-ins for Supabase and Resend (one failing user, a key used before, a failed mark, no secret, no key).
- In timezones half an hour off the hour (India), the email comes at 08:30, because the job runs at :00 and :15.
- Checked with one real email to the admin (the owner looked at it in Gmail). A caller's email was only checked in tests, and the login behind a lead link only up to the redirect.
- Each email may take 10 seconds at most, so one that hangs can't use up the 60 seconds of the others.

**Task 3**
- New file `lib/email-link.ts` (+ test): the link types, the fixed destination and the title per type, and the `link_invalid` path. The page and `confirmEmailLink` both use it.
- The Continue button is a plain `<form>` posting to the Server Action, so it also works without JavaScript. `confirmEmailLink` returns nothing, because it always redirects.
- A missing token or unknown type redirects from inside `<Suspense>`, so it is a client redirect (with a meta refresh as fallback), not a 307.
- The go-live checklist is in Tech.md §12 and the Resend steps in `supabase/templates/README.md` §4.
- Checked with a production build: GET twice changes nothing, the page is `noindex`, `no-referrer` and `no-store`, bad links go to `link_invalid`, and Continue with a bad token while signed in shows the toast on the dashboard. The browser window wouldn't resize, so 390 px was checked in a 390 px frame.
- The round with real emails used `hi+m7@ivanzrno.com`, because `hi@ivanzrno.com` already belongs to the caller `test2`. Gmail delivers it to the same inbox; for Supabase it's a new address. The owner checked: invite (opening the link twice, Continue, onboarding, a second Continue says already used), email change to `hi+m7b@…`, forgot password, inbox not spam, SPF/DKIM/DMARC pass.
- **Resend an invite was not tried** with Resend SMTP (the owner said it isn't needed).
- The test caller `m7test` (now `hi+m7b@ivanzrno.com`, no leads) is still in the database. Deactivate it on the Users page if it gets in the way.

## Context

Today nobody is told when something happens. A caller doesn't see that their demo was sent, and the admin doesn't see a new lead in the queue. The bell is an empty placeholder (`components/app-shell/notification-bell.tsx`). The morning email switch in Settings saves but does nothing. Supabase's built-in mailer only reaches members of the Supabase organization, so real callers can't be invited.

M7 adds the bell, the morning email and real email delivery.

### What exists (checked 2026-12-14)
- `profiles.morning_email_enabled`, `profiles.last_morning_email_on` and the enum `notification_type` exist. No column uses the enum yet.
- `pg_cron` and `pg_net` are available but not installed. Vault has no secrets. The `supabase_realtime` publication exists and is empty. There are no leads or calls in the database.
- **`service_role` can't update `profiles` or read `auth.users`** (DB.md §2.1 says it can; fix that line). The email therefore needs database functions.
- The app isn't live. `APP_URL` is `http://localhost:3000`, which Supabase can't call.

### Owner decisions (M7 Q&A, 2026-12-14)
1. **Sender:** `CallScan <noreply@ivanzrno.me>`. The owner has a Resend account with this domain verified.
2. **Not live yet.** Everything is built and tested locally. Going live is a checklist at the end of M7.
3. **Morning email at 08:00 in the user's own timezone**, weekends included. Overdue items repeat daily until handled. **No email on a day without callbacks, follow-ups or overdue items.**
4. **Contents:** Overdue, Callbacks today, Follow-ups due. Each item shows company, phone, time or due day, and a link to the lead. At most 10 per section, then "and 5 more". No notes or prices. English.
5. **The admin's email** also has a queue line ("4 leads wait for a demo, 2 for payment"). **If that is all there is, the admin still gets the email.** Callers' overdue follow-ups are not in it.
6. **Undo removes the notification.** Demo awaiting picked again on a lead that already waits gives no second one. A demo sent again does.
7. **Money:** Sold with "Commission already paid" is one notification. Pay all owed is one with the total. Editing or deleting a payment, or changing a sale, gives none.
8. **Extra events:** the admin marks a caller's lead **Lost**, and the admin **cancels a sale**. When a sender cancels a transfer, "Leads received" just disappears.
9. **Click targets:** see the table in task 1. A notification whose lead is gone or was sent on stays readable but can't be opened.
10. **Live count and a small toast**, no sound, no browser push. Latest 20 with **Show more** and **Mark all read**. No page of its own. Deleted after 90 days.
11. **Email links open a page with a Continue button**, so mail scanners can't use up a one-time link.

### Technical choices
- **Triggers for status changes and transfers, direct calls for money.** Triggers on `status_changes` and `transfers` cover `set_lead_status`, `send_leads`, `cancel_transfer`, `respond_transfer` and `deactivate_user` without replacing them. Money needs grouping, so `mark_sold`, `cancel_sale`, `record_commission_payment` and `pay_all_commissions` are replaced and call a helper.
- **Undo works through a foreign key.** A notification points to its `status_changes` row with `on delete cascade`, and `undo_status_change` already deletes that row.
- **The row stores facts (`data jsonb`), not text.** Texts and links are built in `lib/notifications/`, so money and dates use the app's formatters and can be tested. This replaces `title`, `body` and `link` in DB.md §2.11.
- **Realtime `postgres_changes`**, as Tech.md §3 plans. DELETE events can't be filtered and carry only the id. So every event just triggers a reload through RLS, and the payload is never shown.

### File map
```
supabase/migrations/20261214120000_notifications.sql        T1   (adjust the dates if needed)
supabase/migrations/20261214130000_morning_email.sql        T2
supabase/setup/morning_email_cron.sql                       T2   run once by the owner at go-live
supabase/tests/  m7_task1_notifications_rls, m7_seed, m7_seed_cleanup (T1); m7_task2_morning_email (T2)
lib/notifications/  describe.ts (text), target.ts (link) + tests      T1
features/notifications/  actions.ts, queries.ts, select.ts, use-notifications.ts,
                         components/ (notification-list, notification-item)     T1
lib/email/  morning-summary.ts + test (pure), resend.ts (server-only)           T2
app/api/cron/morning-email/route.ts                         T2
app/(auth)/auth/confirm/page.tsx  (replaces app/auth/confirm/route.ts)          T3
```

---

## Rules for all tasks (each agent reads this first)

- Read [AGENTS.md](../AGENTS.md) and the doc sections your task names. Read the Next guides for what you touch in `node_modules/next/dist/docs/app/`.
- **Only your own task.** Never commit, push or create branches.
- **Migrations:** load the `supabase` and `supabase-postgres-best-practices` skills. Every function has `search_path = ''` and `execute` revoked from `public, anon`. End the file with its `schema_migrations` insert, as in `20261214110000_respond_transfer.sql`. **Ask the owner to run it in the SQL editor and wait**; don't try the MCP apply. Then regenerate `lib/supabase/database.types.ts`, run the advisors, and update DB.md with its Migration log.
- **RLS script** in the format of `supabase/tests/m6_task2_respond_rls.sql` (fake users, never commits, PASS/FAIL lines). The owner runs it. MCP is for read-only queries only.
- **UI:** shadcn only, Base UI `render` prop, Remix icons, semantic tokens.
- **Server Actions:** `getCurrentUser()`, zod, return `ActionResult`. Pure logic goes in `lib/` with Vitest tests and relative imports.
- **Secrets:** the owner puts keys into `.env.local` and the dashboards. Never ask for a key in the chat, print one, or log an email address.
- **Filter by `user_id` or `owner_id` in every query**; the admin's RLS returns more than their own rows.
- **Done means:** `npm run lint`, `npx tsc --noEmit`, `npm test` and `npm run build` pass (run from `C:\Users\…`, capital C); checked in the browser in dark and light, desktop and 390 px; docs updated; status ticked here and in PRD §17.
- The caller account is `test.invite`. It may still be signed in at `127.0.0.1:<port>` while the admin is at `localhost:<port>`; look there first. Ask the owner to sign in once at most, with all checks together.

---

## Task 1: Notifications table and the bell

**Goal:** every event below appears in the right person's bell within a second or two, and a click opens the right place.
**Read:** PRD §4.4, §8, §9.4, §9.5, §11.1; DB.md §2.6, §2.11, §4, §6; Tech.md §3.

### Migration
**Enum:** nothing uses `notification_type`, so drop and recreate it: `demo_sent, sold, lead_lost, sale_cancelled, payment_recorded, transfer_received, transfer_accepted, transfer_declined, queue_new, audit_finished, audit_failed`.

**Table `notifications`:** `id uuid`, `user_id` (→ profiles, cascade), `type`, `data jsonb` (an object), `lead_id` (→ leads, set null), `transfer_id` (→ transfers, cascade), `status_change_id bigint` (→ status_changes, cascade), `read_at`, `created_at`.
- Indexes: `(user_id, created_at desc)`, `(user_id) where read_at is null`, and one per foreign key where not null.
- RLS: select own rows; update own rows with a column grant on `read_at` only. No insert or delete for API roles, nothing for `anon`.
- `alter publication supabase_realtime add table public.notifications`.

**`add_notification(user, type, data, lead, transfer, change)`:** internal, no API role. Skips an inactive user, and the person who did the action.

| Source | Event | Who | `data` |
| --- | --- | --- | --- |
| Trigger: insert on `status_changes` | Demo sent by the admin on a caller's lead | lead owner | `company, demo_link, follow_up_at` |
| same | Lost by the admin on a caller's lead | lead owner | `company, lost_reason` |
| same | Caller picks Demo awaiting or Pending payment, and `from_status` is different | every active admin (`queue_new`) | `company, username, status, agreed_price` |
| Trigger: insert or status update on `transfers` | pending | receiver | `username, list_name, whole_list, lead_count` |
| same | accepted / declined | sender; the receiver's "Leads received" is marked read | same |
| same | cancelled (also by a deactivation) | nobody; "Leads received" is deleted | |
| `mark_sold` | Sold on a caller's lead, once, after the payment | seller | `company, commission, paid` |
| `cancel_sale` | Sale with a commission cancelled | the commission's user | `company` |
| `record_commission_payment` | One payment | that user | `company, amount, sales: 1` |
| `pay_all_commissions` | All owed, once | that user | `amount` (total), `sales`, and `company` if it is one sale |

- `status_change_id` is set for the three `status_changes` events only. The Sold notification stays after Cancel sale.
- The trigger on `status_changes` ignores `sold`, rows without a lead, and the admin's own leads.
- The four money functions keep their signature, grants and lock order. Copy them from `20261213100000_sales.sql`; only the call is new.

**Cleanup:** `create extension pg_cron with schema pg_catalog` (with the two grants from the Supabase install guide), and a daily job `notifications-cleanup` that deletes rows older than 90 days.

### Script and test data
- `m7_task1_notifications_rls.sql`: every row of the table above, and:
  - Undo removes the notification, also for the admin's Demo sent and Lost
  - the same status again gives no second `queue_new`; a demo sent again gives a new one
  - Sold with "already paid" and Pay all owed give exactly one
  - the admin's own leads and inactive users give none
  - nobody reads or marks someone else's, changes another column, inserts or deletes; the helper can't be called
- `m7_seed.sql` and its cleanup, like the M6 ones ("M7T …"): about 25 notifications of all types for the admin and for `test.invite`, read and unread, one with a deleted lead.
- Ask the owner to run `m3_task3`, `m5_task1`, `m5_task3`, `m6_task1` and `m6_task2` again, because their functions now also write notifications.

### Text and links (`lib/notifications/`, tested)

| Type | Text | Opens |
| --- | --- | --- |
| `demo_sent` | **Demo sent to Salon Ana** · Follow up on 16 Dec · separate **Open demo** link | the lead |
| `sold` | **Salon Ana was marked Sold** · Your commission: 200,00 €, paid (left out at 0) | the lead |
| `lead_lost` | **Salon Ana was marked Lost** · the reason, if any | the lead |
| `sale_cancelled` | **The sale to Salon Ana was cancelled** · Its commission was removed | the lead |
| `payment_recorded` | **You were paid 450,00 €** · For Salon Ana / For 3 sales | `/payments` |
| `transfer_received` | **ana sent you Frizeri Osijek** / **5 leads** · 95 leads | `/lists` |
| `transfer_accepted`, `transfer_declined` | **ana accepted / declined Frizeri Osijek** | the sent list if it still exists, else `/lists` |
| `queue_new` | **Salon Ana wants a demo** / **agreed to buy** · From ana · the agreed price | `/admin/queue` + `queueSearch(status)` |

- The lead link is `/lists/<list id>?lead=<lead id>`, only while the lead is the user's own. Embed `lead:leads(list_id)` with `.eq("lead.owner_id", userId)`, as `getRecentActivity` does. The transfer's list comes from `transfer:transfers(source_list_id)`, which turns null when the list is deleted.
- Reuse `formatMoney`, `LOST_REASON_LABEL`, `queueSearch`, `relativeTime` and the date helpers.
- An unknown type or broken `data` gives a plain fallback text, never an error.

### Bell
- `app-header.tsx`: a gate in `<Suspense>` loads the unread count and the first 20 (`queries.ts`) and passes them with the user's id, timezone and `serverNow()`. If that fails, the bell shows no count; pages must not fail with it.
- `use-notifications.ts` (browser client, the same select string):
  - One channel per user. INSERT and UPDATE filtered by `user_id`, DELETE without a filter. Call `await supabase.realtime.setAuth()` before subscribing, because without the session RLS lets nothing through. Remove the channel on unmount.
  - Every event, every reconnect and every return to the tab leads to one debounced reload of the count and the loaded rows. Missed events aren't sent again.
  - Toast: only for ids that came as INSERT, after the reload, with an **Open** button. Use the notification's id as toast id and dismiss it when the row disappears (Undo).
- Popover: "Notifications" with **Mark all read**, rows with a dot for unread and the relative time, **Show more**, and the existing empty state. It scrolls inside and fits 390 px. The label says "Notifications, 3 unread"; the badge shows at most "9+".
- A row is a real `Link`. The click marks it read at once and closes the popover. If the target is the current page, also call `router.refresh()`. "Open demo" is a separate link beside it, not inside.
- Actions: `markRead(id)` and `markAllRead()`.

### Opening a lead in its list (`?lead=`, also used by task 2)
- `app/(app)/lists/[listId]/page.tsx`: with `?lead=` and no other view parameter, find the lead's page (new `findLeadPage` in `features/leads/queries.ts`: count the leads before it by `created_at`, then `id`, in this list). Show that page and pass `openLeadId` to `LeadsView`. If the lead isn't in this list, ignore it.
- `LeadsView` expands the row, scrolls to it, and replaces the URL with the plain view (`leadViewSearch`), so a reload stays on the page and the same link works again.

**Check:**
- Two sessions side by side: each event arrives without a reload, with the right text and target. Undo makes it disappear, with its toast.
- A lead on page 3 of a list opens expanded, on desktop and as a card. A deleted or sent lead can't be clicked.
- Read in one tab, and the other tab follows. Offline and back online: the count is right.
- Docs: DB.md §1, §2.11, §4, §6, §7 and the log; Tech.md §2 and §3; PRD §17.

---

## Task 2: Morning summary email

**Goal:** at 08:00 local time, everyone with something to do gets one email, and nobody else does.
**Read:** PRD §4.4, §11.2, §13; DB.md §2.1, §2.5 "Reminders", §6, §7; Tech.md §7, §9.
**The owner first:** a Resend API key (sending access only, limited to the domain) as `RESEND_API_KEY`, `EMAIL_FROM=CallScan <noreply@ivanzrno.me>`, and a random `CRON_SECRET` in `.env.local`.

### Migration
Both functions are `security definer`, with `execute` for `service_role` only.

| Function | Rules |
| --- | --- |
| `morning_email_recipients(p_now timestamptz default now())` | Users who are active, onboarded, have the switch on, whose local hour is 8, who haven't been emailed on that local day, and who have something to list. Returns `user_id, email` (from `auth.users`), `username, timezone, local_day`, per section a total and the first 10 items (`lead_id, list_id, company, phone, kind, at`), and for the admin the two queue counts (null for callers). |
| `mark_morning_email_sent(p_user uuid, p_day date)` | Sets `last_morning_email_on`. |

- Sections, by the rules in DB.md "Reminders" and only on own leads:
  - **Overdue:** callbacks whose time has passed (earlier today included) and overdue follow-ups, oldest first
  - **Callbacks today:** the rest of today
  - **Follow-ups due:** due, not overdue
- The queue counts are the same as `getWaitingCount`. They alone are enough for the admin to get an email.
- `create extension pg_net with schema extensions`. The migration does **not** schedule the job.

`supabase/setup/morning_email_cron.sql`, run by the owner at go-live: stores `app_url` and `cron_secret` in Vault (placeholders in the file, never real values) and schedules `morning-email` at `0,15 * * * *`, with `net.http_post`, the bearer header from Vault and a 60 s timeout. The 08:15 run only catches what failed at 08:00.

`m7_task2_morning_email.sql`, with fixed `p_now` values: 07:59, 08:00 and 08:59; two far-apart timezones; both daylight-saving days; each section's borders; more than 10 items; switch off, inactive, already sent today, nothing to list; admin with only the queue; a caller never gets queue counts; `authenticated` can't call either function.

### Email
- `lib/email/morning-summary.ts` (pure, tested): returns `{ subject, html, text }`.
  - Subject: "3 callbacks and 2 follow-ups today", with ", 4 overdue" added; "4 overdue" or "6 leads wait for you" when that is all.
  - Inline styles like `supabase/templates/invite.html`. Company name links to `/lists/<list>?lead=<lead>`, the phone is a `tel:` link. Empty sections are left out, "and 5 more" links to the dashboard. Footer: "You can turn this email off in Settings."
  - **Escape every value from the database.** Company names come from CSV files.
  - Times in the user's timezone, through `lib/time.ts` and `lib/leads/reminder.ts`.
- `lib/email/resend.ts` (`server-only`): the `resend` package, with the idempotency key `morning/<user>/<day>`.
- `POST /api/cron/morning-email`:
  - Checks `Authorization: Bearer CRON_SECRET` with a constant-time comparison, and refuses everything if the variable is missing. `proxy.ts` already skips this path. `maxDuration = 60`.
  - Sends one by one and marks a user only after Resend accepted the email. One failure doesn't stop the others. Answers and logs counts and error codes only.
  - If Resend says the key was already used with other content, the email went out before: mark it as sent. Check the exact error in the Resend docs.
- Settings: the switch works already. Change its text to "At 8:00 your time, on days with callbacks or follow-ups.", for the admin with "or leads in the queue".

**Check:**
- Real emails, locally: in Settings, pick a timezone where it is now 08:xx, then call the route with `curl`. Check it in Gmail on desktop and phone, dark and light. A second call sends nothing.
- A link opens the right lead, also when signed out (login, then the lead).
- Wrong or missing secret → 401. No email with the switch off, or with nothing to do.
- Docs: DB.md §2.1 (the `service_role` line), §6, §7, §8 and the log; Tech.md §1, §2, §7, §9; `.env.example`; PRD §17.

---

## Task 3: Auth emails through Resend, and go-live

**Goal:** invites, resets and email changes reach any address from `noreply@ivanzrno.me`, and a mail scanner can't use up the link.
**Read:** PRD §5; Tech.md §4, §12; `supabase/templates/README.md`.

### Owner steps (write them into `supabase/templates/README.md`, replacing "Sending limits")
1. Resend: a second API key only for Supabase (sending access, limited to the domain). Turn off click and open tracking for the domain, because it rewrites the links. Add a DMARC record if there is none.
2. Supabase → Auth → SMTP: host `smtp.resend.com`, port `465`, user `resend`, password = that key, sender `noreply@ivanzrno.me`, name `CallScan`.
3. Supabase → Auth → Rate Limits: custom SMTP starts at 30 emails an hour, which is enough. This is where to raise it.
4. Check that the three templates in the dashboard are the ones in the repo.

### Continue page
- Replace `app/auth/confirm/route.ts` with a page at the **same URL**, so the templates and redirect URLs stay. It sits under `app/(auth)/` for the card layout.
- Opening it changes nothing. It shows a title by type ("Join CallScan", "Reset your password", "Confirm your new email") and one **Continue** button. No automatic submit: scanners run scripts too.
- The button calls a Server Action in `features/auth/actions.ts` with the route's logic unchanged: `verifyOtp`, the fixed destination per type, the deactivated message, and the `link_invalid` redirects. A missing token or unknown type goes there at once.
- `noindex` and `no-referrer` on the page, since the URL carries the token.

### Go-live checklist (Tech.md §12)
Written in order, for the owner:
1. Vercel project and all env vars, with `APP_URL` = the live address.
2. Supabase Site URL and redirect URLs.
3. `supabase/setup/morning_email_cron.sql` with the live address and the same `CRON_SECRET`.
4. A check the next morning: `cron.job_run_details`, `net._http_response` and Resend's log.
5. One real invite from start to finish.

Until then, links in emails point to `localhost` and work only on the owner's computer.

**Check:**
- Ask the owner for one address outside the Supabase organization that they can open, for one round: invite → Continue → onboarding; forgot password; email change; resend an invite.
- Opening a link twice without Continue doesn't use it up. After Continue, the second use says it was already used.
- The emails arrive in the inbox, not in spam, and show SPF and DKIM as passed.
- Docs: PRD §5 and §17 (the built-in mailer note in M1); Tech.md §2, §4, §12.

---

## Verification of the milestone (by whoever finishes last, production build)

1. A caller picks Demo awaiting; the admin's bell shows it live, and the click opens the queue. The admin sends the demo, and the caller's click opens the lead, expanded.
2. Sold with the commission paid, a partial payment, Pay all owed, Cancel sale, Lost: one notification each.
3. Send, accept, decline and cancel a list between the two accounts.
4. One morning email per account; none for an account with nothing to do.
5. An outside address is invited and finishes onboarding.
6. All M7 scripts and the repeated M3–M6 scripts PASS. The advisors show nothing new, except lint 0029 for definer functions.
7. The owner runs `m7_seed_cleanup.sql`.
