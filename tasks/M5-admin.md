# M5: Admin — implementation plan (8 tasks, one agent each)

## Status

Run in order, 1 → 8, one agent session each. Each starts when the owner says so.

- [x] **Task 1:** Sales: tables, money functions, Sold form, Admin Sales page, test data
- [x] **Task 2:** Payments: recording them (admin) and the caller's Payments page
- [x] **Task 3:** Admin queue, Lost from the queue, count in the sidebar
- [x] **Task 4:** Admin Follow-ups page
- [x] **Task 5:** Dashboard: real sales numbers and the earnings summary
- [x] **Task 6:** Users page and user detail, with Pay all owed
- [x] **Task 7:** Audit limit and ranking permission per user
- [x] **Task 8:** Deactivate and Reactivate; milestone check

The order differs from PRD §17 because most items need the sales tables. The "Sold form, commission, payments, Sales page" item is split over tasks 1 and 2: tick it after task 2.

### Deviations from the plan
_(each task adds its own here)_

**Task 1** (2026-12-13)
- `sales_overview` also has `previous_status`, the status Cancel sale puts the lead back to, so the confirmation can name it.
- Shared pieces added on the way: `components/date-picker.tsx` (now also used by Call later), `components/page-links.tsx` (taken out of `leads-pagination.tsx`), `components/panel-scrim.tsx` (taken out of `dashboard-lists.tsx`) and `lib/sales/view.ts`. `StatusDialogs` renders the status pop-up and the Sold form for both lead views.
- The agreed price's messages changed a little, since it now uses `parseAmount` ("Enter an amount like…").
- Cancel sale is already disabled, with a reason, while a sale has payments. Task 2 only has to add the payments.
- The commission field and "Commission already paid" in the **Sold** form have no page yet: they show only on callers' leads, which the admin sells from the queue. Check them in the browser in task 3. The commission field in **Edit sale** is checked, and the database side is covered by the RLS script.
- **Test data left in the database on purpose**, for tasks 2 to 8: the lists "M5 test" of the admin and `test.invite`, and their sales. Run `m5_seed.sql` again on the day of each task, since its times are relative to now. `m5_seed_cleanup.sql` removes it.

**Task 2** (2026-12-13)
- **The caller's totals are added up in TypeScript**, not in SQL: this task has no migration, `sales_totals` is admin-only, and PostgREST aggregates are off. `getCommissionTotals(userId)` in `features/payments/queries.ts` reads all of the user's commissions (not one page) and adds them in whole cents. Task 6 can use it, or take the totals from `admin_user_stats`.
- `SaleRow.commission` now carries its `payments`, loaded by `listSales`. `payments-section.tsx` shows paid and owed, so the panel's own list keeps only the commission. It has to sit inside a side panel, because its pop-ups and scrim render there.
- Both tables on `/payments` have 50 rows per page, each with its own page number in the URL.
- Shared pieces added on the way: `components/money-card.tsx` (taken out of `sales-totals.tsx`) and `lib/paging.ts` (taken out of `lib/sales/view.ts`).
- **The caller's page was checked by the owner**, signed in as `test.invite`. The agent checked the admin side in the browser, and a caller's rows in the database (no `sales` rows, only their own commissions and payments). The server responses of `/payments`, `/dashboard` and `/lists` were checked as `test.invite` in task 6: no sale amount and no sale note in them.

**Task 3** (2026-12-13)
- Only **one** line of `m3_task3_status_changes_rls.sql` became wrong, not two: its Demo sent check uses a lead in Demo awaiting. A check was added for Demo sent outside the queue.
- Each tab shows at most **200** leads (`QUEUE_LIMIT`), with a line under the list when there are more. The counts are always complete.
- **Lost on the admin's own lead is a dial**, also from the queue, as PRD §4 says. Only Lost on a caller's lead isn't.
- The demo contact is now a link (email, WhatsApp, profile) everywhere `LeadStatusDetails` is used, so callers have it in their own lead view too.
- A lead in Demo awaiting that already had a demo also shows the earlier link and date.
- Shared pieces for tasks 4 and 6: `LeadInfo` (`features/admin/components/lead-info.tsx`; `stacked` for a side panel), `TeamLead` (`features/admin/queries.ts`), and `DetailLink`.
- The Sold form's commission field and "Commission already paid", left over from task 1, were checked in the browser here.
- The agent checked the admin's side; **the owner confirmed that everything works** and had the task ticked. The database showed no sign-in or status change by `test.invite` after the build, so repeat the caller's steps in task 8's milestone check: Demo awaiting raises the admin's count, the caller sees the demo link and follow-up date, and a lead the caller has moved is refused in the queue.
- Not checked in the browser: that cancelling a sale made from the queue puts the lead back in it (the RLS script covers the database side). Look at it in task 8's milestone check.
- **Test data changed while checking**, both leads of `test.invite`: "M5T Demo awaiting, email" is now Demo sent, and "M5T Pending payment, Instagram" is sold with its commission paid. "M5T Pending payment" is sold too. Run `m5_seed.sql` again before task 4.

**Task 4** (2026-12-13)
- For task 6: `listFollowUps(ownerId)` in `features/admin/queries.ts` reads one user's follow-ups, and `FollowUpsList` (`features/admin/components/follow-ups-list.tsx`) shows them with their side panel. It doesn't reload by itself: the page calls `useRefreshOnReturn`, as `FollowUpsView` does. Its group heading is the username.
- The pages of 1,000 are read by the last id, not by offset, so a follow-up that is closed between two requests can't make the query skip another one.
- The panel also shows the calls, website badges and Google link, as the queue does. The admin's own lead has an **Open its list** button; the list opens unfiltered.
- The days shown are the lead owner's. Both test accounts are in Europe/Zagreb, so different timezones are covered by the unit tests only.
- Checked as the admin only. The page uses `requireAdmin()` like the other admin pages; opened as `test.invite` in task 6: 404.
- `npm test` fails in every file ("Cannot read properties of undefined (reading 'config')") when the terminal's path starts with a lowercase `c:`. Run it from `C:\Users\…`.
- No test data was changed.

**Task 5** (2026-12-13)
- The dashboard's months are whole calendar months in the viewer's timezone, as on the Sales page. If the viewer's timezone is behind the admin's, a sale dated the admin's today is in their earnings at once, and in the Sales card and graph once that day has started for them. Task 6's months should be whole months too, so the pages agree.
- `dashboard_earnings` returns null for what a role doesn't have (not 0). The generated types say `number`; `DashboardEarnings` in `features/dashboard/queries.ts` has the real ones.
- "Commission owed to the team" is all-time, but its link opens the Sales page on this month, so Owed there can be lower.
- The skeleton has no titles, because the page doesn't know the role yet when it shows it.
- The agent checked the admin's side, including a sale made on the dashboard and cancelled on the Sales page. **The owner checked `test.invite`'s numbers** (4 sales, 600 € earned, 310 € paid, 500 € owed). The caller's layout at 390 px was checked with their real figures in task 6, in dark and light.
- The test data is as `m5_seed.sql` made it: the test sale was cancelled and its lead is Demo sent again.

**Task 6** (2026-12-13)
- On a user's page only **Results** follows the month. **All sales** lists every sale of the user, 50 per page, so an old sale that is still owed is always there. Commission paid and owed are all-time, as decided.
- The months offered start at the team's first call or sale. Lost without a reason shows as "No reason". The admin's own page has no commission section.
- Pay all owed sends the total of the sales listed in the dialog, so what is shown is what is paid. When it is refused, the open dialog updates itself to the new total.
- Shared pieces added on the way: `components/month-select.tsx` and `components/figure-card.tsx`, `features/sales/components/sales-list.tsx` (taken out of `sales-view.tsx`) and `payment-fields.tsx` (taken out of `payment-dialog.tsx`). `FollowUpsList` has an optional `title` in place of the username.
- **For tasks 7 and 8:** `UserStats` (`features/admin/queries.ts`) already has `audit_daily_limit`, `ranking_check_allowed`, `is_active` and `deactivated_at`, and the header of `user-detail-view.tsx` is the place for Deactivate. Task 7's last check is done: the RLS script proves that a caller's direct update of both audit columns is refused (`42501`).
- Checked in the browser as the admin, and then **as `test.invite`** (the owner signed in): 404 on both Users pages and on Queue, Sales and Follow-ups; no Admin group in the sidebar; Payments and the dashboard match the database; no Demo sent or Sold in the status menu; the demo link, the admin's note and the follow-up date show on a Demo sent lead. **Still open for task 8:** payments made with Pay all owed, seen on the caller's `/payments` (the test data had been seeded again by then, so only ordinary payments were there).
- The inactive look (muted row and badge) wasn't seen in the browser, since no user is inactive yet. Look at it in task 8.
- The 404 page is Next's own and hard to read in the dark theme (black on dark). It's the same on `/lists/<unknown id>`, so it isn't new; it needs an `app/not-found.tsx`.
- The test data is as `m5_seed.sql` made it: it was run again after the checks, so 500 € is owed to `test.invite`. The caller check changed nothing.

**Task 7** (2026-12-13)
- **The owner confirmed the task as finished** and had it ticked. Types, lint, tests and build pass.
- For task 8: the controls are already disabled for an inactive user, with "Reactivate the user to change these settings." That look can only be seen once a user is deactivated, so check it there.

**Task 8** (2026-12-13)
- `deactivation_preview` counts a lead in No answer with an open follow-up as **Demo sent**, as the queue does. So the dialog and the queue show the same deals.
- Moved follow-ups and due dates are set to the **same day in the admin's timezone**, so nothing moves by a day when the two timezones differ.
- **Delete** also deletes the user's import records (file names and skipped rows), since they hold lead data.
- If the login block fails after the deactivation, a second dialog says so and offers to try it again (`blockLogin`). The user is kept out by `is_active` in the meantime. This dialog wasn't seen in the browser, because the block didn't fail.
- The message shows in four places: the login form, an open session (`getSessionUser` → `/auth/signout?reason=deactivated`), a session whose token can't be renewed any more (`lib/supabase/proxy.ts`), and an email link (`/auth/confirm`).
- The block stops new logins and token renewals. A token that is already out stays valid at Supabase until it expires, but it finds no leads, since they were moved or deleted.
- `m5_seed.sql` now also removes lists that were moved to the admin ("… – M5 test"), and it and the cleanup remove import records named "m5t-….csv", which outlive their list.
- Checked in the browser on the production build: the whole milestone flow up to Cancel sale, with both accounts; the dialog in dark, light and at 390 px; a wrong username for Delete is refused; **Move** with `test.invite` (new names, skipped rows, follow-up days, open session signed out with the message, muted row and badge, locked audit settings, paying a commission afterwards). The points left over from tasks 3, 6 and 7 are done too.
- The queue reloads when the window gets the focus, so a lead the caller has moved is usually gone before the admin can act. With the dialog already open, the action is refused ("The caller has changed this lead.").
- All M5 RLS scripts PASS on a local copy with every migration; `m5_task8_deactivate_rls.sql` PASS on the real database too (owner). Advisors: lint 0029 for the three new functions, nothing else new.
- **Wrong password:** Supabase checks the ban before the password, so the message shows for any password typed with a deactivated email. Noted in PRD §5.
- **The owner signed in as `test.invite`:** refused with the message while deactivated; after Reactivate the login worked, with no leads.
- **Delete** was then checked on fresh seed data: the list and its 21 leads are gone; calls, commissions, payments and the 500 € owed stayed; the admin's own list is untouched. A status change from a page that was still open signs the user out with the message, and also shows "Couldn't save the status. Try again." The removed import records are covered by the RLS script only, since the seed has none. The account was reactivated afterwards.
- The test data is incomplete now (`test.invite` has no leads). `m5_seed_cleanup.sql` removes the rest.

## Context

Callers can work their leads, but nothing happens after "Demo awaiting" or "Pending payment": the admin can't see those leads, mark one Sold, or track commission. `/admin/users`, `/admin/queue`, `/admin/sales`, `/admin/follow-ups` and `/payments` all say "Coming soon", and sales on the dashboard are always 0. M5 closes that loop: the admin handles demos and sales, pays commission and manages users, and callers see what they've earned.

### Owner decisions (M5 Q&A, 2026-12-13)
1. **Queue tabs:** Demo awaiting, Pending payment and **Demo sent**. In the last one the admin can mark Sold or resend the link.
2. **The admin can mark a caller's lead Lost** from the queue, with a reason. It isn't a dial. All other statuses stay with the caller.
3. **New queue items:** a count next to Queue in the sidebar (Demo awaiting + Pending payment). A bell notification for them comes in M7.
4. **Cancel sale** puts the lead back to its previous status and removes the sale and its commission. Refused while payments are recorded (delete those first). Sale amount, date, commission and note can also be edited; commission can't go below what is already paid.
5. **Sold form:** "Commission already paid" checkbox, off at first; ticking it records the full payment today. €0 commission is allowed. **No commission on the admin's own leads**, and the field isn't shown there.
6. **Payments are recorded per sale**, plus **Pay all owed** on the user's page (one date and note, settles every open commission).
7. **Month filter:** Sales filters by sale date, and paid and owed are those sales' figures; it has "All time". On Users, dials, positive answers, sales, earned commission and Lost reasons follow the month; paid and owed are all-time.
8. **Earnings summary** under the dashboard cards. Caller: Earned this month · Paid this month · Owed in total → Payments. Admin: Revenue this month (follows Me / Team) · Commission owed to the team → Sales.
9. **Deactivation:** leads moved to the admin sell as the admin's own, with no commission. The dialog first shows the open deals. Past sales and owed commission stay with the user, also if the leads are deleted. Reactivating restores the login, not the leads.
10. **Follow-ups page:** read-only for callers' leads, grouped by user: overdue, due, upcoming. Opening a lead shows contact details, demo link and notes.

Also agreed: the sale amount is pre-filled from the agreed price; the sale date can be past, not future; Sold is in the status menu on the admin's own leads; callers see payment notes, never sale notes or sale amounts; user detail is its own page; Payments is hidden from the admin's sidebar; audit settings are stored now and take effect in M8/M9; no notifications until M7.

### Technical choices for all tasks
- **Sale and payment dates are plain `date` columns** (`sold_on`, `paid_on`), replacing `sold_at timestamptz` and `paid_at` in DB.md. The admin picks a day, so no timezone can move a sale to another month. "Today" (the default and the latest allowed day) is in the admin's timezone.
- **All money writes go through RPCs.** `authenticated` gets `select` only on the three tables. Functions are `security definer`, `search_path = ''`, check the active admin themselves, and `execute` is for `authenticated` only. Error codes as in `20261212120000_status_changes.sql`: `42501`, `P0002`, `55000`, `22023` (with a message the app can show).
- **Callers' leads the admin may act on** = those in Demo awaiting, Demo sent or Pending payment, or with an open follow-up (`follow_up_at is not null`). The functions check this again, so a stale page can't change a lead the caller has since moved.
- **The admin can't read callers' lists.** `lists(name)` is null for their leads, and `toLeadRow` in `features/leads/queries.ts` would crash on it. Admin queries use a select without `lists` and join the owner: `owner:profiles!leads_owner_id_fkey(id, username, timezone)`.
- **Filter by owner or seller in every query.** The admin's RLS returns everyone's rows.
- **Money maths is done in SQL** (`numeric`), not by adding up page rows in TypeScript.

### File map
```
app/(app)/admin/{sales,queue,follow-ups,users}/page.tsx    T1, T3, T4, T6
app/(app)/admin/users/[userId]/page.tsx                    T6, T7, T8
app/(app)/payments/page.tsx                                T2
features/sales/       actions, queries, schemas, components: sold-dialog, sales-table, sale-panel (T1), payments (T2)
features/payments/    queries, components (caller's page)  T2
features/admin/       queue (T3), follow-ups (T4), users (T6-T8), lead-info panel (T3, reused in T4 and T6)
lib/months.ts, lib/money-input.ts + tests                  T1
lib/admin/follow-up-groups.ts + test                       T4
supabase/migrations/  20261213100000_sales (T1), …110000_admin_queue (T3), …120000_dashboard_sales (T5),
                      …130000_admin_users (T6), …140000_deactivate_user (T8)
supabase/tests/       m5_task{1,3,5,6,8}_*_rls.sql, m5_seed.sql, m5_seed_cleanup.sql
```
Adjust a migration's date prefix if a later one has been applied since. Tasks 2, 4 and 7 have no SQL.

---

## Rules for every task (each agent reads this first)

- Read [AGENTS.md](../AGENTS.md), PRD §2, §4, §5, §9, §10 and §14, DB.md §2.5–2.9, §4 and §6, Tech.md §2–4, and the Deviations above. Read the Next guide for what you touch in `node_modules/next/dist/docs/app/` (there is no `01-app` folder), e.g. `guides/streaming.md`, `guides/server-actions.md`, `guides/preserving-ui-state.md`.
- **Only your own task.** Don't start the next one.
- **Migrations:** load the `supabase` and `supabase-postgres-best-practices` skills. Write the file with its own `schema_migrations` insert at the end (as in `20261212150000_dashboard.sql`), then **ask the owner to run it in the SQL editor and wait**. Don't try the MCP apply. Afterwards regenerate `lib/supabase/database.types.ts`, run the advisors, and update DB.md and its Migration log.
- **RLS script** per migration, in the format of `supabase/tests/m4_task1_dashboard_rls.sql` (fake users, never commits, PASS/FAIL lines). The owner runs it. A new RPC is expected to give advisor lint 0029.
- **No inserts, updates or deletes through MCP.** Read-only queries are fine.
- **UI:** shadcn only, Base UI `render` prop, Remix icons, semantic tokens. Tables on desktop and cards below `md`, as in `features/invites/components/invites-list.tsx`. Pop-ups use `components/responsive-dialog.tsx`; dialog state uses `hooks/use-transient-open.ts`. Money through `formatMoney`, empty values through `NoData`.
- **Server Actions:** check the role first (like `isAdmin()` in `features/invites/actions.ts`), validate with zod, return `ActionResult`, call `refresh()` when the page's data changed.
- Session reads go inside `<Suspense>`. Pure logic goes in `lib/` with relative imports and Vitest tests.
- **Never commit, push or create branches.** The owner does that.
- **Done means:** `npm run lint`, `npx tsc --noEmit`, `npm run build` and `npm test` pass; checked in the browser in dark and light, desktop and 390 px; docs updated; status ticked here and in PRD §17. If `next dev` crashes, check against `next build` + `next start -p 3001`.
- The caller test account is `test.invite`. Prove caller rules with the RLS script first, and ask the owner to sign in only when something can't be proved without it, once, with everything to check in one go. If they don't have the password: **Forgot password** on the login page, with the email shown on the user's page.

---

## Task 1: Sales and the Sold form

**Goal:** the admin marks their own lead Sold from the status menu, and sees, edits and cancels sales on `/admin/sales`.

**Migration `20261213100000_sales.sql`**
- `sales`, `commissions`, `commission_payments` as in DB.md §2.7–2.9, with: `sold_on` / `paid_on` dates; `sale_amount > 0`; `commissions.amount >= 0`; an index on every foreign key, plus `sales (seller_id, sold_on)`, `sales (sold_on)`, `commissions (user_id, sold_on)` and `commission_payments (user_id, paid_on)`. Payment `created_at` and `updated_at`.
- RLS, one select policy each: `sales` admin only; the other two `user_id = (select auth.uid()) or (select public.is_admin())`. No write grants.
- Trigger `payments_not_exceed` as a safety net: the payments of a commission never exceed its amount. It locks the commission row.
- Views, both `security_invoker`: `commission_balances` (DB.md §3) and `sales_overview` (sale + seller username and active flag + commission id, amount, paid, owed).

| Function | Rules |
| --- | --- |
| `mark_sold(p_lead_id, p_sale_amount, p_commission, p_sold_on, p_note, p_commission_paid) → jsonb` | Locks the lead. Own lead: any status, and a commission is refused. Caller's lead: only those named in "Technical choices", and a commission ≥ 0 is required. Refused if already sold or in a transfer. Sets `sold`; clears callback, follow-up and lost reason; keeps demo fields and agreed price. Writes a non-dial `status_changes` row with `previous` in the same shape as `set_lead_status`. Inserts the sale, the commission (copying company and date) and, if ticked and above 0, a full payment dated today. Returns `{ sale_id, lead }`, with `lead` as `set_lead_status` returns it. |
| `update_sale(p_sale_id, p_sale_amount, p_commission, p_sold_on, p_note)` | Keeps `commissions.sold_on` equal to the sale's. Commission not below what is paid. |
| `cancel_sale(p_sale_id)` | `55000` if any payment exists. Restores the lead from `previous` of its latest `sold` log row, deletes that row, the commission and the sale. If the lead was deleted, only removes the records. |
| `record_commission_payment`, `update_commission_payment`, `delete_commission_payment` | Amount > 0 and at most what is owed; `paid_on` not in the future. |
| `pay_all_commissions(p_user, p_paid_on, p_note, p_expected_total) → int` | One payment per open commission, in one transaction. `55000` if the total owed isn't the expected one (something changed since the page loaded). |
| `sales_totals(p_month date default null)` | Count, revenue, commission, paid, owed for that month's sales, or all. `security invoker`. |

- Also `create or replace undo_status_change`: refuse a change to `sold` (`55000`, `undo_sold`). Otherwise an Undo would leave the sale behind.

**Test data:** `m5_seed.sql` and `m5_seed_cleanup.sql`, built like the M4 ones (list "M5 test", companies "M5T …", relative to now, safe to run again). For the admin and `test.invite`: leads in Demo awaiting, Pending payment and Demo sent; follow-ups upcoming, due, overdue and one kept open by a No answer; Lost calls with reasons; sales this month and last, with commission unpaid, partly paid, fully paid and €0; one sale whose lead was deleted. Tasks 2–8 use the same data. The cleanup also removes the money rows, payments first.

**Shared helpers** (tested)
- `lib/money-input.ts`: `parseAmount(text, { allowZero })`, moved out of `parsePrice` in `lib/leads/status-pick.ts`, which then calls it.
- `lib/months.ts`: parse `?month=2026-12` or `all`, default to the current month in the user's timezone, label ("December 2026"), month list, first and last day.

**UI**
- `sold-dialog.tsx` (react-hook-form + zod + `Field`): sale amount (from the agreed price), sale date (Popover + Calendar, as in `call-later-fields.tsx`, future days disabled), commission and "Commission already paid" (callers' leads only), note ("Only you see this"). It takes a small `{ id, company, agreed_price, owner }` object, so the queue can use it in task 3.
- `status-menu.tsx`: add **Sold** to the "Not a call" group; rename `canSendDemo` to `isAdmin` in `LeadStatusContext` and its two providers (`leads-view.tsx`, `dashboard-lists.tsx`). `useStatusPicker` opens the Sold dialog, patches the row from the result and calls `onSaved`. The toast says "Marked as Sold" and has no Undo, since Cancel sale does that.
- `/admin/sales`: month Select with "All time", totals (Revenue, Commission, Paid, Owed), and a table: date, company, caller ("You"), sale amount, commission, paid, owed. 50 per page. Opening a sale shows a side panel (bottom sheet on phones) with its details, **Edit** and **Cancel sale** (AlertDialog that names the status the lead returns to).

**Check:** RLS script: a caller reads no sales and only their own commissions, every RPC refuses callers and inactive users, cancel restores each earlier status, commission can't go below paid. Browser: sell an own lead from the list and from the dashboard; edit the date into last month and see it move; cancel it.

---

## Task 2: Payments

**Goal:** the admin records what they paid, and callers see what they've earned. No SQL.

- **Sale panel, Payments section** (reusable, used again in task 6): paid and owed; payments with date, amount and note; Edit and Delete (with confirmation); **Record payment**, pre-filled with the full amount owed and today's date, so one click settles a sale and a smaller amount is a part payment. Nothing to record when owed is 0. While payments exist, Cancel sale explains why it's blocked.
- **`/payments` (caller):** Total earned, Total paid, Total owed; sales table (company, sale date, commission, paid, owed); payment history (date, amount, note, related sale). It reads `commission_balances` and `commission_payments` filtered by `user_id`, never `sales`. Empty state for no sales.
- **The admin** doesn't see Payments in the sidebar, and `/payments` redirects them to `/admin/sales`. `NavMain` is part of the static shell, so take Payments out of `MAIN_NAV` and stream it in through a gate like `AdminNavGate` in `app-sidebar.tsx`.
- Put the totals in a query helper that task 6 can call for any user.

**Check:** pay in two parts, then try to overpay; edit and delete a payment; a fully paid sale shows owed 0. As `test.invite`: only their own rows, and no sale amount or sale note in the page or the network responses.

---

## Task 3: Admin queue

**Goal:** `/admin/queue` lists every lead waiting for the admin, with the actions to finish it.

**Migration `20261213110000_admin_queue.sql`:** `create or replace set_lead_status`, same signature and grants. On someone else's lead the admin may set `demo_sent` and now `lost`, only on the leads named in "Technical choices" (otherwise `55000`, "The caller has changed this lead"). There, `notes` and contact details in `p_details` are ignored. Everything else stays the same. Undo already works for the admin's own change.
- RLS script: the new rules, plus a caller's own picks as before. In `m3_task3_status_changes_rls.sql`, change the two lines this makes wrong (Lost on a caller's lead was refused; Demo sent on a caller's New lead worked).

**Page**
- Tabs in the URL (`?tab=`), each with its count: **Demo awaiting** (default), **Pending payment**, **Demo sent** (`follow_up_at is not null`, so a lead with a No answer after its demo stays in). Oldest first: by `status_changed_at`, and by `demo_sent_at` in the last tab. Include the admin's own leads, labelled "You".
- Each entry is a card: company, phone, caller, status, waiting since, channel and contact (linked), agreed price, owner name, website badges and link, Google link, caller's notes, demo link and sent date if any. The audit comes in M8.
- Actions: **Mark Demo sent** ("Send again" in the last tab), **Mark Sold** (`sold-dialog.tsx`), **Mark Lost**. Use `StatusDialog` with a new option that hides the note field on callers' leads, and `useStatusPicker` for saving and the 10-second Undo. A saved lead leaves its tab at once; Undo brings it back through a refresh.
- `lead-info.tsx`: a read-only view of a lead (contact details, notes, status details) for this page and tasks 4 and 6. The existing `LeadNotes` and `LeadContactDetails` are editable, so don't use them for callers' leads. `LeadStatusDetails` can be reused.
- **Sidebar count:** a `Badge` in `NavAdmin` with Demo awaiting + Pending payment, hidden at 0. Read it in `AdminNavGate`, so `refresh()` updates it, and count again with the browser client when the path changes or the tab becomes visible (at most every 30 s).
- The page reloads on return with `useRefreshOnReturn`.

**Check:** as `test.invite`, set Demo awaiting and see the count go up for the admin. Demo sent → the caller sees the link and the follow-up date. Sold on a caller's lead creates the commission. Lost doesn't change the caller's dials. A lead the caller moved meanwhile gives the plain message.

---

## Task 4: Admin Follow-ups page

**Goal:** `/admin/follow-ups` shows every open follow-up in the team. No SQL, read-only.

- Query: `follow_up_at is not null`, all owners, with the owner's username and timezone. Read in pages of 1,000 (PostgREST's limit).
- `lib/admin/follow-up-groups.ts` (tested): group by owner ("You" first, then by username); in each group overdue, due, upcoming, then by due date. Use `followUpState` from `lib/leads/reminder.ts` with the **lead owner's** timezone. Test both sides of a day border in two timezones.
- Each group: username and counts ("2 overdue · 3 due · 1 upcoming"), then company, phone, status, demo sent date, due date and an overdue or due badge. Upcoming rows are muted.
- Opening a lead shows `lead-info.tsx` in a side panel (bottom sheet on phones). The admin's own leads also link to their list.
- `useNow` and `serverNow` keep the labels right; `useRefreshOnReturn` reloads. Export the list so task 6 can show one user's follow-ups.

**Check:** counts match a read-only query; a lead with a No answer after its demo is listed; nothing can be edited.

---

## Task 5: Dashboard sales and earnings

**Goal:** the Sales card and graph show real numbers, with the earnings row under the cards.

**Migration `20261213120000_dashboard_sales.sql`**
- `create or replace dashboard_daily`: `sales` = sales per `sold_on`, for `seller_id = me` or everyone. Keep the separate branches per scope. Count sales in their own subquery, so joining them to calls can't multiply either.
- `dashboard_earnings(p_scope) → (earned_month, paid_month, owed_total, revenue_month)`: one row, same checks as `dashboard_daily`. For callers: their own commission, and `revenue_month` null. For the admin: `revenue_month` follows the scope, `owed_total` is the whole team's in both, the other two are null. The month is in the viewer's timezone.
- RLS script, including: a caller never gets revenue; a cancelled sale disappears; a deactivated user's sales count for the team. Update any line in the M4 script that expects `sales` to be 0.

**UI:** `earnings-summary.tsx` in `ScopeNumbers` under `StatCards`, with its own Suspense and skeleton. One card, three figures for a caller (link to Payments) and two for the admin (link to Sales), wrapping at 390 px. `period.ts` and the graph need no change.

**Check:** card, graph and earnings match a read-only query for Me, Team and `test.invite`; selling and cancelling updates them; Team dims the row while loading like the cards.

---

## Task 6: Users page and user detail

**Goal:** `/admin/users` compares users by month, and `/admin/users/[userId]` shows one.

**Migration `20261213130000_admin_users.sql`**
- `admin_user_stats(p_month date, p_user uuid default null)`: per onboarded user: username, email, role, active, deactivated date, audit settings; for the month: dials, positives, sales, commission earned and Lost-reason counts (own dials only, so the admin's Lost on a caller's lead counts for nobody); all-time: paid and owed; now: follow-ups due or overdue. It replaces `admin_list_users` in DB.md. Aggregate each table in its own subquery. Months are in the admin's timezone.
- `admin_update_user_settings(p_user, p_audit_daily_limit, p_ranking_allowed)`: limit 0–1000. The screen for it is task 7.

**UI**
- **Users:** month Select (`lib/months.ts`, no "All time"), table with the columns of PRD §9.1, active users first, then inactive ones muted with an "Inactive" badge. Lost reasons as a total with the breakdown in a Popover. Commission cells show "—" for the admin. Cards on phones. A row links to the detail page and keeps the month.
- **Detail:** header with username, email and status; the same stats with the month Select; their follow-ups (task 4's list); their sales (task 1's table filtered by `seller_id`, with the payments panel of task 2); all-time paid and owed. Unknown id → 404.
- **Pay all owed** (when owed > 0): a dialog listing the open sales and the total, with a date and a note. It sends the total shown as `p_expected_total`; if that was refused, reload and say "The amount changed. Check it again."

**Check:** every number matches a read-only query for two months; Pay all owed settles several sales with the same date and the caller sees the payments; a caller gets a 404 on both pages and `42501` from both functions.

---

## Task 7: Audit limit and ranking permission

**Goal:** the admin sets both per user on the detail page. No SQL.

- An "Audit settings" card on `/admin/users/[userId]`: **Audits per day** (number, 0–1000, 0 = no audits) and **Google ranking check** (Switch). Follow `features/settings/components/preference-controls.tsx`: each saves on change, with a toast; the number saves on blur or Enter and goes back to the old value if it fails. Also shown for the admin's own account; disabled for inactive users.
- Text under the card: "Takes effect when web audits are available."
- Action in `features/admin/` calling `admin_update_user_settings`, sending both values each time.
- Confirm in DB.md §2.1 that callers can't update these columns themselves.

**Check:** values survive a reload; -1, 1001, 2.5 and an empty field are refused with a message; a caller's direct `update` on `profiles.audit_daily_limit` is refused.

---

## Task 8: Deactivate and Reactivate, milestone check

**Goal:** the admin can close and reopen a caller's account.

**Migration `20261213140000_deactivate_user.sql`**, all admin only, and only for a user with the role caller:
- `deactivation_preview(p_user) → jsonb`: lists, leads, and how many are in Demo awaiting, Demo sent, Pending payment and Call later; commission owed.
- `deactivate_user(p_user, p_leads_action)`, `move` or `delete`, one transaction. **Move:** the user's lists get `owner_id` = the admin and the name "[username] – [list name]", cut to 100 characters; then their leads and imports get the same owner. Update the lists first: `leads_classify_guard` copies the owner from the list. **Delete:** delete the lists (leads go with them; calls and sales stay). Then `is_active = false`, `deactivated_at = now()`. Leave a comment that M6 must cancel pending transfers here.
- `reactivate_user(p_user)`: `is_active = true`, `deactivated_at = null`.

**App**
- **Deactivate** on the detail page: a dialog with the preview ("3 open deals: 1 Demo awaiting, 2 Pending payment. Leads you take over earn no commission."), links to the queue and the sales page, a choice between Move (default) and Delete, and typing the username to confirm Delete. The action calls the RPC, then bans with `createAdminClient().auth.admin.updateUserById(id, { ban_duration: '876000h' })`. If the ban fails, the user is still locked out by `is_active`: say so and offer to try again.
- **Reactivate:** unban (`'none'`) first, then the RPC. Say that their leads don't come back.
- **Login:** `signIn` shows "This account has been deactivated. Contact your admin." for `user_banned`. If the sign-in succeeds but the profile is inactive, sign out and show the same. `getSessionUser` sends an inactive profile to `/auth/signout?reason=deactivated`, which goes to `/login?error=deactivated`; the login form shows the message.
- **Test with a wrong password too.** It isn't known whether Supabase checks the ban before the password. If it does, the message shows for any password typed with a deactivated email. Keep the message, since the owner asked for it, and note the exception in PRD §5 next to "Errors never reveal whether an email has an account".

**Check:** deactivate `test.invite` with Move: the lists arrive with the new names, skipped rows included; an open session is signed out at the next click with the message; stats, sales and owed stay under "Inactive" and can still be paid. Reactivate: login works, with no leads. Repeat with Delete on fresh seed data.

**Milestone check** (production build, as the admin and as `test.invite`): import → Demo awaiting → queue → Demo sent → follow-up → Pending payment → Sold with commission → part payment → caller's Payments and dashboard → Users → Pay all owed → Cancel sale. All M5 RLS scripts PASS and the advisors show nothing new. Tell the owner to run `m5_seed_cleanup.sql`.

---

## Verification

Each task has its own **Check**, plus "Done means" in the rules. Task 8's milestone check covers the whole flow end to end with both accounts. The money rules are proved twice: by the RLS scripts in the database, and in the browser against read-only queries.
