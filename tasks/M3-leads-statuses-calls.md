# M3: Leads, statuses and calls — implementation plan

## Status

Run in order, 1 → 5. Each task builds on the one before it.

- [x] **Task 1:** Lead table (pagination, filters, sort, search in a list, selection, export selected, mobile cards)
- [x] **Task 2:** Add, edit and delete leads; expanded view with notes and contact details
- [x] **Task 3:** Status dropdown, pop-ups, call logging, 10-second Undo, Lost reasons
- [x] **Task 4:** Call count and last outcome, Open now, callback badges, search across all lists
- [x] **Task 5:** Follow-ups: Demo sent on the admin's own leads, scheduling, display; milestone check

**Milestone done, 2026-12-12.**

### Deviations from the plan
_(each task adds its own here)_

**Task 1**
- **Migration applied by the owner in the SQL editor:** [20261211200000_leads_search_key.sql](../supabase/migrations/20261211200000_leads_search_key.sql). Checked afterwards: `search_key` is generated, stored and not null; `authenticated` can read it but not write it; `anon` can't read it. The owner also inserted the migration history row.
- **RLS script run by the owner, every line PASS (2026-12-11):** [m3_task1_leads_search_rls.sql](../supabase/tests/m3_task1_leads_search_rls.sql). It also covers what the browser check couldn't: an admin with callers' leads present.
- **Letter folding exists twice**, in the SQL and in `lib/search.ts`. A test reads the migration file and fails if the two maps differ. Change both together (a new migration plus `lib/search.ts`).
- **No `viewKey`.** `leadViewSearch(view)` identifies a page. `filterKey(view)` covers only search and filters, so changing the sort keeps the selection.
- **`getMatchingLeads(scope, search)`** takes the view as a query string and parses it on the server, so it accepts only what the URL accepts.
- **The Sort menu shows on every width**, not only on mobile: date added and callback time have no column to click.
- **No ⋯ column and no expanded id yet.** Both would be empty; task 2 adds them.
- **A page past the end** (`page=99`) redirects to the last page. PostgREST answers such a request with `PGRST103`, which `queryLeads` handles.
- **Menus use `hooks/use-transient-open.ts`**, which closes them when the page is hidden. Use it for dialogs in tasks 2 and 3 too.
- **The sticky selection bar sits at `top-18` on desktop**, because the app header is sticky and 56 px high.
- **Known limits for task 3:**
  - `countLeft` checks the status and website filters, not the search text. A row edited so that it no longer matches the search isn't counted in `shift`.
  - With the list sorted by Status or Calls, a status pick also changes a row's position, so a row can move to another page. `shift` doesn't cover that.
- **Run `npm test` from PowerShell.** From Git Bash, Vitest fails with "Cannot read properties of undefined (reading 'config')", for the older tests too.
- **Browser check** (production build on port 3001, Chrome, as the admin, 149 leads):
  - **M2's leftover merge check passed:** toast and highlight, both imports listed, and the skipped rows open on the merged list.
  - **Search:** "cosic" and "ĆOSIĆ", an owner name, a phone typed three ways, `%` and `_` as plain characters, no match, and clearing.
  - **Filters, sort and paging:** several statuses, Booking including leads with Web + booking link, the Company, City and Calls headers, Back, and a filtered and sorted URL opened directly.
  - **Selection and export:** kept across pages and sort, select all 149, cleared by a new filter. The import preview recognised all 149 exported leads as duplicates.
  - **Layout:** dark and light, desktop and 390 px (iframe), both empty states, no console errors.
  - **Fixed during the check:** the selection bar covered the app header's buttons while scrolling.
  - **Not checked:** a caller account; `shift` in the browser (no row can change status before task 3; it has unit tests); the order when sorting by Status, Calls or callback time (every test lead is New with no calls).
- **Test data left in the database** (the test account): the lists "M3 merged" (149 leads, 2 imports) and "M3 empty" (0 leads). They're usable for task 2. Delete them from the Leads page afterwards; orphaned imports can be removed with `delete from public.imports where list_id is null;`.


**Task 2**
- **Migration applied by the owner in the SQL editor:** [20261212100000_delete_leads.sql](../supabase/migrations/20261212100000_delete_leads.sql). The owner's history row has version `20261212100000`, not the `20261211210000` the file was first written with, so the file was renamed to match. Checked afterwards through MCP (read only): `delete_leads` returns `uuid[]`, is `security invoker`, `anon` can't execute it; `leads_notes_length` exists; advisors show nothing new.
- **`delete_leads` returns the deleted ids (`uuid[]`), not a count.** When some ids are skipped (gone, or in a transfer), the app needs to know which rows to drop from the screen. `deleteLeads` reports `{ deleted, requested }`, and the dialog shows a warning toast for a partial delete.
- **`timezone` is on `SessionUser` already** (the plan had it in task 3), for the callback and sent dates in the expanded view. `LeadsView` takes a `timezone` prop. New: `lib/format-date.ts`.
- **Label maps are in `lib/status.ts` already:** `DEMO_CHANNEL_LABEL` and `LOST_REASON_LABEL` (task 3 only adds the caller-status list and the pop-ups).
- **`lib/money.ts` formats with `Intl` hr-HR**, so it gives `1.234,50 €` (the euro sign after the number), not the `€1.234,56` written in PRD §14.
- **Added shadcn `alert`** (`components/ui/alert.tsx`), for the "Already in [list] of [username]" notice.
- **Rules for the form and the server live once**, in `lib/leads/form.ts` (`leadFromForm`); the zod schema in `features/leads/schemas.ts` calls it, so the form and `addLead` / `updateLead` can't disagree. Lengths are errors, not silent cuts (the import still truncates). Email is checked loosely (`a@b.cc`).
- **`useTransientState`** (in `hooks/use-transient-open.ts`) is the general form of `useTransientOpen`, for "the lead being edited / deleted" state. Use it for task 3's pop-ups too.
- **Notes are patched into the row at once** (and put back if the save fails), so collapsing and reopening a row right away shows the new text. If the panel is closed when a save fails, a toast says the last edit was lost.
- **Contact fields accept any link `cleanUrl` can read** (not only facebook.com / instagram.com). Task 3's "stored as Facebook or Instagram only if it is a link to that site" is about the pop-up contact.
- **A lead in a pending transfer** has Edit and Delete disabled in its ⋯ menu.
- **The expanded view has no audit section** (M8) and no follow-up date (task 5). Status details are chosen by `lib/leads/status-details.ts`.
- **Browser check** (production build on port 3001, Chrome, as the admin):
  - **Add lead:** empty form errors, an unreadable website, success with the "Lead added" toast, a duplicate phone typed in another format ("Already in M3 empty of ivan.zrno" → Add anyway). Both Add lead buttons (header and empty state).
  - **Edit:** the form is pre-filled; Website Facebook → `zeta-salon.hr` changed the badge from Social to Web.
  - **Expanded view:** opens on row click and on the chevron; a note typed and the row collapsed at once was saved (still there after a reload); owner name saved on blur and shows in the row; a bad email shows an error and keeps the text.
  - **Delete:** one lead from its ⋯ menu. The selection bar's Delete opened "Delete 28 leads?" and Cancel changed nothing.
  - **Bulk delete, done by the owner and confirmed by a read-only count:** 50 leads deleted at once from "M3 merged" (143 → 93, nothing else changed). My own attempt with 28 leads was blocked, so the owner ran this one.
  - **Layout:** dark and light on desktop; the 390 px card expands, the Add lead sheet scrolls in one column; no console errors.
  - **Not checked:** the warning line with counts for Demo awaiting / Demo sent / Pending payment / Sold (no lead can have those statuses before task 3; the wording is simple and the counting is in the dialog's `activeSummary`); the status details panel for statuses other than New; a caller account; "Select all N matching" followed by delete.
- **RLS script run by the owner, every line PASS (2026-12-12):** [m3_task2_delete_leads_rls.sql](../supabase/tests/m3_task2_delete_leads_rls.sql). 25 checks:
  - **`delete_leads` arguments:** no ids, null and 2,001 ids fail with `22023`; 2,000 unknown ids return nothing.
  - **What A can delete:** other users' and locked leads are skipped without an error and the locked lead stays. A mix deletes only A's own unlocked leads (including a Demo awaiting one) and returns exactly those ids.
  - **Notes limit:** 5,000 characters save and clearing a note saves. 5,001 characters are refused with `23514` on update and on insert.
  - **Add, edit, duplicates:** A can add a lead to their own list (status New, no calls) and edit its contact details. A can't edit B's lead or a locked lead (0 rows), can't add a lead to B's list (`42501`) and can't set a status with a direct update (`42501`). `find_duplicates` by phone shows B's list name and username.
  - **Admin:** can read B's Demo awaiting lead, but `delete_leads` ignores callers' leads; the admin deletes their own.
  - **`anon`:** can't call `delete_leads` (`42501`).
  - **Afterwards:** B's leads and the locked lead are untouched.
- **Test data left in the database:** in "M3 empty": one lead, "Zeta Test Salon" (a note, owner name, a bad-email attempt that wasn't saved). "M3 merged" has 93 leads after the owner's deletes (149 at the start of task 2). Task 3 can use them, or import a sample again.

**Task 3**
- **Migration applied by the owner in the SQL editor:** [20261212120000_status_changes.sql](../supabase/migrations/20261212120000_status_changes.sql). Checked afterwards through MCP (read only): table exists with RLS on, `authenticated` has SELECT only, one read policy, 4 indexes, both functions `security definer` with `search_path = ''`, `anon` can't execute them. The owner inserted its `schema_migrations` history row afterwards (confirmed through MCP).
- **RLS script:** [m3_task3_status_changes_rls.sql](../supabase/tests/m3_task3_status_changes_rls.sql), about 100 checks. **Every line passes on a local PGlite copy of all 10 migrations** (the same harness reproduced the owner's real task 2 result). **Owner's run on the real database (2026-12-12): every line PASS except one**, "Admin: sees the log of every user" (`users: 4`). That was a bug in the check, not the app: it counted every actor, and the real database also holds the owner's own rows from the browser check. The check now counts only the script's three users. **Re-run by the owner (2026-12-12): every line PASS.**
- **Pop-ups wait for the server** (Call later, Demo awaiting, Pending payment, Lost): they stay open with a spinner and show errors inline, instead of closing and changing the row at once as the plan says. A refusal such as an invalid detail can then be fixed in place. New and No answer are optimistic and roll back on error.
- **Undo is allowed for 15 s** (the toast lasts 10 s): the actor's own latest change on the lead, lead not locked since. Refusals use codes (`undo_too_late`, `undo_superseded`, `undo_locked`, `undo_lead_gone`, `undo_not_found`) mapped to short messages in `features/leads/actions.ts`. One toast per lead; a newer pick on the same lead replaces it.
- **`set_lead_status` doesn't call `refresh()`:** rows live in client state, so the action returns the changed lead and the row is patched. Sold and pending-transfer refusals are `55000`, permission refusals `42501`, bad details `22023`.
- **Follow-up and callback times** are stored as the start of the day / the chosen time in the **lead owner's** timezone (`lib/time.ts`, `date-fns` + `@date-fns/tz`). "Next week" is +7 days. The default callback time is the next quarter hour, at least 1 minute ahead. A nonexistent local time (DST gap) moves forward; an ambiguous one takes the first.
- **Price parsing** (`lib/leads/status-pick.ts`): `1.200,50` and `1200.50` work; a lone `1.200` is read as 1200; at most 2 decimals; the parsed amount is shown under the field.
- **Pop-up prefill:** Demo awaiting / Pending payment preselect the lead's saved demo channel, else the first channel the lead has a contact for (WhatsApp uses the phone number; Email if none), and the note box is prefilled from `lead.notes`; `notes` is sent only if changed. A Facebook or Instagram contact is saved on the lead only if the link is to that site.
- **Pop-ups are bottom sheets on phones** (`components/responsive-dialog.tsx`). Added shadcn `calendar`.
- **Types were typed by hand first**, then compared against the MCP generator's output; `previous` is `NonNullable<Json>`, as generated.
- **Known limits:**
  - Sorting by Status or Calls moves a row to another page after a pick; `shift` doesn't cover that (also listed under task 1).
  - The call-later pop-up doesn't prefill an existing callback time.
  - In a filtered view a row that no longer matches stays on screen until the next load, and the "n of N" count isn't lowered; `shift` handles the paging.
- **Browser check** (production build on port 3001, Chrome, as the admin, against the real database):
  - **Statuses:** No answer, Call later (quick picks, calendar with past days disabled, time), Demo awaiting (channel, empty email → inline error), Pending payment (`1.200,50` saved as 1200.5), Lost (note + reason, saved as `too_expensive`). A New pick counts as a call too.
  - **Counts and Undo:** Call later twice on one lead gave 2 calls; Undo brought back 1 call and the first callback time (checked in the database). Undo after No answer restored New / No calls.
  - **Cancel:** closing a pop-up changed nothing (still New, 0 changes in the database).
  - **Paging:** with Status = New filtered, one lead left the filter and "Next" started page 2 at the right lead (`shift=1`), none skipped.
  - **Layout:** dark and light on desktop; at 390 px (iframe) the card's status menu fits and the Demo awaiting pop-up is a bottom sheet with full-width buttons.
  - **Not checked in the browser:** "Too late to undo" and a locked lead (covered by the RLS script), a caller account.
- **Test data left in the database** (not deleted, per the owner's rule): in "M3 merged", Test salon 001–006 have a status change each (Call later, Pending payment, Lost, Demo awaiting, No answer, New) and `status_changes` rows. Reset them if a clean list is needed.

**Task 4**
- **No migration and no RLS script**, as planned. The search over all lists uses the same `queryLeads` owner filter as task 1.
- **Calls column on desktop:** the last outcome is a second line under the count, like the other columns; on one line the table would need to scroll sideways on a laptop. Cards show "3 calls · No answer, 2 days ago".
- **Search on the Leads page:** `LeadsView` without a `listId` covers all lists and takes the lists table as `children`, shown while the search is empty. It's one component, so the search box keeps the focus while typing. "Clear filters" keeps the search there; clearing the search also drops the filters. The count line says "N leads found in all lists" (no "of N total").
- **`LeadDisplayContext`** gives rows and cards `now`, `timezone` and `showList`. Task 5's follow-up line only needs `lib/leads/reminder.ts` and `lead-reminder.tsx`.
- **Callback states:** overdue is strictly `callback_at < now`, and `now` is rounded down to the minute, so a 14:30 callback turns red at 14:31. "Today" follows the user's timezone.
- **`hours.ts` got `storedWorkingHours()`**, which reads the JSON column safely. An end equal to the start counts as running to the next day.
- **Fixed during the browser check:**
  - Undo clicked after moving from the search results to the list said "Undone", but the list still showed the new status. The same lead can now be on two pages that Next keeps mounted, so a hidden view refreshes the page on screen, and a view reloads its rows when the user comes back to it.
  - A call made seconds ago showed "in 1 min." (rounded-down clock, server clock slightly ahead). It's now "just now".
  - At 1280 px the table made the whole page scroll sideways. `min-w-0` on `SidebarInset` in the app layout keeps wide tables scrolling in their own box, on every page.
- **Browser check** (production build on port 3001, Chrome, as the admin, Saturday 02:00 in Zagreb):
  - **Open now:** 24 hours → Open, Friday 22:00–04:00 → Open, split shift → Opens 8:30, closed on Saturday → Closed, no hours → nothing. Other times of day are covered by unit tests.
  - **Callback:** "Callback 13 Dec, 00:45", "Callback today 02:05", then "Callback overdue" in red without a reload.
  - **Search:** "salon" in all lists, part of a phone number, no match, Clear search, status filter, page 2, select all 85 matching, Clear filters, the list link, Back.
  - **Status pick and Undo** from the results, also after moving to the list.
  - **Layout:** light and dark, 1440 / 1280 / 1100 / 900 px and 390 px cards; no console errors.
  - **Not checked:** a caller account, and the admin's search with callers' leads present (the database has none; the owner filter is the one the task 1 RLS script covers).
- **Test data left in the database:** a new list "m3-task4-hours" with 5 leads (M3T4 …, 031 777 000–004). Night bar is on Call later (overdue) and Split shift on No answer, one call each. Delete the list from the Leads page when it's no longer needed; the calls stay in `status_changes`.

**Task 5**
- **No migration and no RLS script**, as planned. `set_lead_status` refusing Demo sent from a caller is covered by the task 3 script.
- **Demo sent is in its own "Not a call" group** at the bottom of the status menu, under the "Call result" statuses. `LeadsView` takes `isAdmin`; a caller's menu is unchanged.
- **Sending again pre-fills the note for the caller too**, not only the link: the database replaces that note each time, so an empty field would have cleared it without a word.
- **Demo links have their own parser** (`parseDemoLink` in `lib/leads/status-pick.ts`), not `cleanUrl`: that one decodes `%2B` and drops tracking parameters, which can break a preview link with a token. `https://` is added when missing; other schemes, `localhost` and IP addresses are refused.
- **The expanded view keeps the demo details after a No answer** while the follow-up is open, so the link is there for the next call.
- **"Due" starts at the stored instant** (`follow_up_at <= now()`), "overdue" 3 calendar days later. The SQL for M4, M5 and M7 is in DB.md §2.5, "Reminders".
- **Browser check** (production build on port 3001, Chrome, as the admin, Saturday 12 Dec):
  - **Demo sent:** empty and invalid links show an error in the pop-up and keep the text; saving gives "Follow-up 14 Dec" and no call; Undo restored New; a link with `%2F` and `%2B` was stored unchanged.
  - **No answer** kept the follow-up on 14 Dec, with the "Demo sent" marker, and counted one call. **Pending payment** cleared it. The log rows have the right `is_dial` values (read-only query).
  - **Due and overdue:** checked by moving the page's clock, so no backdating was needed: upcoming until Sun 23:59, due from Mon 00:00 to Wed 23:59, overdue (red) from Thu 00:00, without a reload.
  - **Delete warning:** "Includes 1 Demo sent · 1 Pending payment." Cancelled. This was open since task 2.
  - **Layout:** the row with its marker in light and dark; the menu and bottom sheet at 390 px in dark only; no console errors.
- **Milestone check:** steps 3, 4 and 5 were done now. Steps 1 and 2, and the export in step 6, were checked as the admin in tasks 1 to 3 and not repeated.
- **Finished by the owner (2026-12-12):**
  - **Caller walk-through** (steps 1–3, and no Demo sent in a caller's menu): works. The log has the caller's own rows (New, No answer, Call later, Demo awaiting).
  - **Final delete:** every list and lead was deleted, and all 16 `status_changes` rows stayed, with `lead_id` null (read-only query).
- **Left in the database:** no lists or leads; 16 test calls, which M4's dashboard will count for December; 4 `imports` rows without a list. Clear them before real use if they're unwanted.

---

## Context

M2 gave callers lists full of imported leads, but the list page is read-only. M3 makes it the screen callers work in all day: find a lead, call it, record the outcome in one or two clicks, move on. It also creates the call log (`status_changes`) that M4's dashboard, M5's stats and M7's emails read.

### Owner decisions (M3 Q&A, 2026-12-11)
1. **Admin statuses:** in M3 the admin can set **Demo sent** (link required, note optional) on their **own** leads. **Sold** isn't in the dropdown until M5, and neither is marking callers' leads as Demo sent.
2. **Follow-up window:** due from the 2nd calendar day after Demo sent, stays **due for 3 days**, then **overdue**. Example: sent Mon 14 Dec → due Wed 16, Thu 17, Fri 18 → overdue from Sat 19. Days follow the lead owner's timezone. The admin Follow-ups page goes into M5.
3. **No answer on an open follow-up** moves it to the next day (the 3 days start again) and the row keeps a small "Demo sent" marker. Any other status clears the follow-up.
4. **Desktop columns:** Company (type under it) · Phone (Open/Closed under it) · Website · Owner name · City (country under it) · Status · Calls + Google link. Clicking a row expands it, one at a time.
5. **A row stays in place** after a status pick, even if it no longer matches the filter, until the filter, sort or page changes. Default order is the file order.
6. **Search:** one box per list, and one on the Leads page across all the user's lists. Matches company, phone and owner name.
7. **Call later picker:** In 1 hour / Tomorrow / In 2 days / Next week, plus calendar and time. User's timezone. Past times are blocked.
8. **Pop-ups** (Call later, Demo awaiting, Pending payment, Lost) include the lead's note. Lost has the six reasons plus **Skip**. Closing without saving changes nothing and counts no call. New and No answer save at once.
9. **Add lead:** company and phone required. If the phone exists in the team: "Already in [list] of [username]" + **Add anyway**. All visible fields are editable; working hours and rating aren't.
10. **Bulk:** Delete and Export only. Select the page or every matching lead. No bulk status change. Deleting Demo awaiting / Demo sent / Pending payment / Sold leads is allowed, with a warning.

Also agreed: contact details are pre-filled in pop-ups and a new one is saved to the lead if that field was empty; no audit section until M8; no notifications until M7.

### Technical choices that apply to all tasks
- **Rows live in client state.** `set_lead_status` must not call `refresh()`, or a picked row would vanish from a filtered view. `LeadsView` holds the rows and patches them from each action's result. If the server re-renders anyway (a session cookie refresh inside an action does that), rows changed in this view are kept in place. This replaces the `useOptimistic` note in Tech.md §3.
- **Paging while calling.** If a caller filters by New, calls all 50 and clicks Next, a plain offset would skip the next 50 leads, because the called ones left the filter. Links to later pages therefore carry `shift` = the number of rows on this page that no longer match, and the query starts at `(page − 1) × 50 − shift`.
- **In-app links only** for paging (`next/link`, not the current plain `<a>`), so the Undo toast and the selection survive a page change.
- **Always filter by `owner_id`** in lead queries. The admin's RLS policy also returns callers' leads in active statuses, so RLS alone would leak them into the admin's own search, selection and counts.
- **"Now" comes from the server** as a prop and ticks every minute on the client (`hooks/use-now.ts`), so relative times don't cause hydration mismatches.

---

## Rules for every task (each session reads this first)

- Read [AGENTS.md](../AGENTS.md), PRD §4, §7.3 and §14, DB.md §2.5, §2.6, §4 and §6, Tech.md §2, §3 and §8, and the Deviations of earlier tasks here. Read the matching guide in `node_modules/next/dist/docs/app/` before writing Next code. `guides/preserving-ui-state.md` matters here: pages stay mounted but hidden after navigation, so dialogs and menus must close on hide.
- **Migrations:** load the `supabase` and `supabase-postgres-best-practices` skills. Write `supabase/migrations/<ts>_<name>.sql`, then **ask the owner to run it in the SQL editor and wait** (the MCP apply was declined in M2). Include the `supabase_migrations.schema_migrations` insert for them to run too. Afterwards regenerate `lib/supabase/database.types.ts`, run the advisors, and update DB.md including the Migration log.
- **RLS scripts:** `supabase/tests/m3_task<n>_*.sql`, same format as [m2_task4_merge_export_rls.sql](../supabase/tests/m2_task4_merge_export_rls.sql) (fake users, never commits, one PASS/FAIL line per check). The owner runs them, in a separate editor tab from the migration.
- **No data deletes through MCP.** Create test data by importing `docs/samples/*.csv` and remove it through the app. The database currently has the two test lists named in the Task 1 deviations.
- **UI:** shadcn components only, Base UI `render` prop, Remix icons, semantic tokens. Check `components/ui/` first. Pop-ups are a `Dialog` on desktop and a bottom `Sheet` below `md`, through one wrapper, `components/responsive-dialog.tsx` (built in task 2, uses `hooks/use-mobile.ts`).
- **Reuse:** `ActionResult`, `getCurrentUser()`, `StatusBadge`, `LeadWebsiteBadges`, `NoData`, `PageHeader`, `lib/status.ts`, `lib/relative-time.ts`, `lib/phone.ts`, `lib/website/*`. Pure logic goes in `lib/` with relative imports and Vitest tests.
- **Done means:** `npm run lint`, `npx tsc --noEmit`, `npm run build` and `npm test` pass; checked in the browser in dark and light, desktop and 390 px; RLS script handed over and its result recorded; docs updated; status ticked here and in PRD §17. If `next dev` crashes on the dynamic route (seen in M2), check against `next build` + `next start -p 3001`.
- **Never commit, push or create branches.** Run the AGENTS.md Next.js feedback pass before the final message.

---

## Task 1: Lead table

**Goal:** `/lists/[listId]` shows the full table with filters, sort, search, paging and selection. Status is still a plain badge.

**1.1 Migration `<ts>_leads_search_key.sql`**
- Add `leads.search_key text generated always as (…) stored`: `company` and `owner_name`, lower-cased with Croatian and common accented letters folded through `translate()`, plus the digits of `phone` and `phone_normalized`. Use `||` with `coalesce` (`concat_ws` isn't immutable). No write grants.
- No trigram index: queries are already limited to one owner's few thousand leads.

**1.2 Pure modules (tested)**
- `lib/search.ts`: `searchPattern(q)`. Folds text with the same letter map as the SQL. A query made only of phone characters with 3+ digits is searched as digits with leading zeros removed, so `099 783`, `+385 99 783` and `00385 99` all match. Escapes `%`, `_` and `\`.
- `lib/leads/view.ts`: parse and build the URL state `q, status, site, sort, dir, page, shift`, dropping unknown values; `viewKey` (everything except `page` and `shift`); page count and range including `shift`.
- `lib/leads/rows.ts`: merge fresh server rows with rows changed in this view (kept in position); count rows that no longer match the filter; remove rows.

**1.3 Queries and actions: new `features/leads/`**
- Move `LeadRow`, `listLeadsPage` and `LEADS_PAGE_SIZE` out of `features/lists/`, and delete `features/lists/components/leads-table.tsx`.
- `queries.ts` → `queryLeads({ ownerId, listId?, view })`. `listId` is optional so task 4 can reuse it. Selects everything the row and the expanded view need, including `pending_transfer_id` and the list name. Filters:
  - status: `in (…)`
  - website: `website_kind in (…)`, and Booking also matches `booking_url is not null`
  - search: `ilike` on `search_key`
- Sort: company, status, last call, callback time, city, date added. Empty values last, `created_at, id` as tie-breaker.
- `actions.ts`:
  - `getMatchingLeads(scope, view)` → `{ id, status }[]`, at most 2,000, read in pages of 1,000.
  - `exportLeads(ids)` → file name + CSV text. Reads ids in chunks of 100 (PostgREST puts them in the URL) and reuses `buildExportCsv` and `exportFileName`. Several lists give one file with the `list` column.

**1.4 UI** (`features/leads/components/`)
- Install `@tanstack/react-table`. It is now **v9** (`useTable`, `tableFeatures`), not the v8 API most examples show, so read the installed docs. Use it for columns, sorting state, selection and expansion; filtering, sorting and paging stay on the server.
- `leads-view.tsx`: the client component that owns rows, selection and the expanded id.
- `leads-toolbar.tsx`: search (300 ms debounce, `router.replace`), Status and Website multi-select menus, a Sort menu on mobile, "12 of 143 leads", Clear filters.
- `leads-data-table.tsx` (from `md` up): the decision 4 columns plus a checkbox and a ⋯ slot, with sortable headers. Calls shows `call_count` only, and the Open/Closed line comes in task 4.
- `lead-card.tsx` (below `md`): the same data as a card, with the `tel:` link.
- `lead-selection-bar.tsx`: "N selected · Export · Clear", in the style of `SelectionBar` in [lists-view.tsx](../features/lists/components/lists-view.tsx). With the whole page ticked it offers "Select all 143 matching leads". Selection is kept across pages and cleared when the filter or search changes.
- `leads-pagination.tsx`: uses `next/link` and `shift`.
- Two empty states: an empty list (Import) and "No leads match" (Clear filters). Dim the table while a new view loads.

**1.5 Check:** filters, sort and paging survive reload and Back; search finds "cosic" for "Ćosić" and a phone typed three ways; export of selected leads re-imports; as admin, no caller's lead appears. Also do M2's leftover check: merge two lists successfully and see the skipped rows on the merged list. RLS script: `search_key` can't be written; a caller can't read another user's leads.

---

## Task 2: Add, edit, delete; expanded view

**Goal:** leads can be managed by hand, and a row opens to show notes and contact details.

**2.1 Migration `<ts>_delete_leads.sql`**
- `delete_leads(p_ids uuid[]) → int`: at most 2,000 ids, **security invoker**, so the existing delete policy (owner, not locked) decides. An RPC because 2,000 ids don't fit in a request URL, and the delete should be all in one transaction.
- Check constraint on `leads.notes`: at most 5,000 characters.

**2.2 Actions and mapping**
- `lib/leads/form.ts` (tested): form values → lead columns, built on `mapRow` so website classification and phone normalization match the import. On edit it returns only the form's columns, so `working_hours`, rating and `place_id` are never overwritten. When `booking_url` equals `website_url`, the form shows it only under Website, so clearing Website clears both.
- `addLead(listId, input, { allowDuplicate })` and `updateLead(id, input, { allowDuplicate })`: duplicate check through `find_duplicates` by normalized phone; on edit, only if the phone changed. A match returns the list name and username for the Add anyway step. Both call `refresh()`.
- `saveLeadNotes(id, notes)` and `updateLeadContact(id, patch)`: no `refresh()`; return the saved values.
- `deleteLeads(ids)`: reports when some couldn't be deleted (already gone, or in a transfer).

**2.3 UI**
- `components/responsive-dialog.tsx` (see Rules).
- `lead-form-dialog.tsx`, shared by Add and Edit: company, phone, website, booking link, type, city, country, Google link, owner name, email, Facebook, Instagram, notes. `Field` + react-hook-form + zod. A link that `cleanUrl` can't read is an error. Phone may stay empty on edit if it already was.
- **Add lead** button in the list header and the empty state. The success toast has "View", which searches the list for the new lead's phone.
- Row ⋯ menu: Edit, Delete. Selection bar: Delete.
- `delete-leads-dialog.tsx`: "Delete 12 leads?" with counts per active status (`ACTIVE_DELETE_STATUSES`, worded like `DeleteListDialog`), taken from the selection, which stores each lead's status.
- `lead-details.tsx`, the expanded view: opens on row click (not on links, buttons or the checkbox) and through a chevron button with `aria-expanded`.
  - **Notes:** saves 800 ms after typing stops, on blur, and when the panel closes. Shows "Saving… / Saved", or an error with Retry that keeps the text.
  - **Contact details:** owner name, email, Facebook, Instagram, edited in place and saved on blur, with an open-link button.
  - **Status details:** callback time, demo channel and contact, demo link, sent date and note, agreed price, lost reason; only those that apply.
- Create `lib/money.ts` (EUR, `hr-HR`, tested).

**2.4 Check:** add with and without a duplicate phone; edit a website from Web to Facebook and see the badge change; hours and rating unchanged after an edit; notes survive a fast collapse and a page change; bulk delete of all matching leads, warning included. RLS script: `delete_leads` ignores other users' and locked leads, including for the admin; `anon` is denied.

---

## Task 3: Status dropdown, call logging, Undo

**Goal:** picking a status is the call log. This is the core of the milestone and its largest task.

**3.1 Migration `<ts>_status_changes.sql`**
- **`status_changes`** as in DB.md §2.6, with its indexes. `actor_id` on delete cascade, like the other tables. One select policy: `actor_id = (select auth.uid()) or (select public.is_admin())`. Select grant only, nothing for `anon`.
- **`set_lead_status(p_lead_id uuid, p_status lead_status, p_details jsonb) → jsonb`**, security definer. Returns `{ change_id, lead }`, where `lead` holds the new status, counter, contact and note fields, so the client needn't refetch. (DB.md planned a plain bigint: update it.)
  - Active user; lead row locked `for update`. Allowed: the owner, or the admin setting `demo_sent` on anyone's lead (M5 adds the UI).
  - Refuse: `demo_sent` by a caller; `sold` always (M5's `mark_sold`); any change to a Sold lead (M5 extends this); a lead in a pending transfer.
  - Validate per status: `call_later` needs a future `callback_at`; `demo_awaiting` needs channel + contact; `pending_payment` needs those plus a price > 0; `demo_sent` needs an http(s) link; `lost_reason` is optional. Demo contact, link and price are kept from before when not sent. `callback_at` is cleared when leaving `call_later`.
  - `is_dial` = the actor owns the lead and the status isn't admin-only. A dial updates `call_count`, `last_call_at`, `last_call_status`.
  - **Follow-up** (stored as the start of the due day in the owner's timezone): `demo_sent` sets it to today + 2 days. `no_answer` on an open follow-up sets it to tomorrow, or keeps the current date if that is later. Every other status clears it.
  - `p_details` may also carry `notes`, and `email` / `facebook_url` / `instagram_url`, which are written only if the lead's field is empty.
  - Saves all previous status, follow-up and counter fields in `previous`.
- **`undo_status_change(p_change_id bigint) → jsonb`**: own change, the latest on that lead, at most 15 s old, lead not locked. Restores `previous`, deletes the log row, returns the lead fields. **Notes and contact details saved with the pick stay**, so undoing a misclick doesn't lose typed text.

**3.2 Code**
- Install `date-fns` and `@date-fns/tz`. `lib/time.ts` (tested, including both daylight-saving changes): start of day and add days in a timezone, date + time → UTC, the four quick picks.
- `lib/status.ts`: caller statuses, Lost reason labels, demo channel labels.
- `lib/auth.ts`: add `timezone` to `SessionUser`, from the profile query it already makes.
- `features/leads/schemas.ts`: one zod schema per status. `actions.ts`: `setLeadStatus`, `undoStatusChange`, neither calling `refresh()`. A contact is stored as Facebook or Instagram only if it is a link to that site.

**3.3 UI**
- `status-menu.tsx`: the badge is the dropdown trigger, on rows and cards. It lists the caller statuses, including the current one, since picking it again counts as a call. Read-only for Sold or locked leads.
- New and No answer save at once. The others open a pop-up, each with the note field:
  - **Call later:** quick picks fill the date and time and don't submit. "In 1 hour" rounds up to 5 minutes; the others keep the time in the time field, which starts at the current time rounded up to 15 minutes. shadcn `calendar` (add it; check that it type-checks with react-day-picker v10) and a time input.
  - **Demo awaiting:** channel, then contact, pre-filled from the last demo contact for that channel, or from the lead's email, phone (WhatsApp), Facebook or Instagram.
  - **Pending payment:** the same plus the agreed price, accepting `1.200,50` and `1200.50`.
  - **Lost:** six reason buttons and Skip. Either one saves.
- The row changes at once and goes back with an error toast if saving fails. Block a second pick on that lead while one is saving.
- **Undo:** a toast for 10 s, one per lead, replaced by a newer pick. Sonner pauses its timer on hover, so a late click can be refused: show "Too late to undo". If the row is no longer on screen, undo still works and the page refreshes.

**3.4 Check:** every status from row, card and 390 px; same status twice counts two calls; closing a pop-up logs nothing; Undo restores status, details and count; filter New, call a few, click Next, and no lead is skipped. RLS script: every refusal above, dial and counter rules, follow-up dates, undo by another user / after 15 s / not the latest, log rows surviving lead deletion, caller sees only their own log, direct inserts and `anon` denied.

---

## Task 4: Calls, Open now, callback badges, search everywhere

**Goal:** each row says what happened last and whether it's worth calling now. No migration.

- `lib/open-now.ts` (tested): hours + time → "Open", "Opens 9:00" (later today) or "Closed"; nothing if the hours are unknown. Europe/Zagreb for every lead. Covers split shifts, 24-hour days, ranges past midnight (`lib/hours.ts` keeps the end before the start) and daylight-saving days.
- `hooks/use-now.ts`, as described in Technical choices.
- `lead-calls.tsx`: "3 calls · No answer, 2 days ago", or "No calls yet". Uses `relativeTime`, whose short style currently gives "2 days ago" and "3 hr. ago".
- `lead-reminder.tsx`, under the status badge: "Callback 14 Dec, 14:30", "Callback today 14:30", or a red "Callback overdue". State logic in `lib/leads/reminder.ts` (tested). Task 5 adds follow-ups to the same two files.
- Put Open/Closed under the phone and the calls line in its column, on cards too.
- **Search on the Leads page:** a search box above the lists, stored as `/lists?q=`. With a query, the lists are replaced by `LeadsView` without a `listId`, with the list name linked under each company. Everything works there: status picks, notes, filters, paging, selection. Clearing the box brings the lists back. Read `searchParams` inside `<Suspense>`.

**Check:** labels at several times of day against the sample hours; an overdue callback turning red without a reload; a status pick and Undo from the search results; as admin, no callers' leads in the results.

---

## Task 5: Follow-ups and milestone check

**Goal:** a demo sent by the admin comes back as a reminder to call. No migration: the rules are in task 3's RPC.

- **Demo sent** in the status menu for the admin only. Every lead listed there is their own, so it never touches a caller's lead. Pop-up: demo link (required, pre-filled when sending again), note for the caller (optional) and the lead's note. It isn't a call, so the count doesn't change, but Undo works.
- `lib/leads/reminder.ts`: `followUpState(follow_up_at, now, timezone)` → upcoming, due or overdue, from the stored due day plus 3 calendar days (tested at the edges and across daylight-saving changes).
- `lead-reminder.tsx`: "Follow-up 16 Dec", "Follow-up due", or a red "Follow-up overdue". Add the small "Demo sent" marker while a No answer lead still has an open follow-up.
- Expanded view: demo link (opens in a new tab), sent date, admin's note and the follow-up date.
- **Handover notes in DB.md for later milestones:** due = `follow_up_at <= now()`; overdue = 3 calendar days later in the owner's timezone; overdue callback = `status = 'call_later' and callback_at < now()`. M4 (dashboard), M5 (Follow-ups page, Demo sent on callers' leads, `mark_sold`) and M7 (morning email, notifications) use these.

**Milestone check, as a caller and as the admin:**
1. Import a sample list, add a lead by hand, and try a duplicate phone.
2. Filter by New and work through more than one page, using every caller status, Undo included.
3. Find a lead by phone from the Leads page.
4. As admin, set Demo sent on an own lead, then No answer: the follow-up stays and the marker shows. Then Pending payment: the follow-up is gone.
5. For due and overdue states, ask the owner to backdate one test lead's `follow_up_at` in the SQL editor.
6. Export and bulk-delete the leads, then delete the list. Calls remain in `status_changes`.

---

## Risks
- **Migrations wait for the owner** in tasks 1–3, so those sessions pause halfway. Writing the pure modules and tests first avoids idle time.
- **New major versions:** TanStack Table v9 and react-day-picker v10 differ from most examples online. Trust the installed types.
- **The folding map exists twice** (SQL and `lib/search.ts`). Task 1 compares them once with a SQL select, and both carry a comment pointing to the other.

## Critical files
- `supabase/migrations/` (3 new), `supabase/tests/m3_*.sql`, `lib/supabase/database.types.ts`
- `features/leads/*` (new), `features/lists/{queries,schemas}.ts`
- `app/(app)/lists/[listId]/page.tsx`, `app/(app)/lists/page.tsx`
- `lib/leads/*`, `lib/search.ts`, `lib/time.ts`, `lib/open-now.ts`, `lib/money.ts`, `lib/status.ts`, `lib/auth.ts`
- `components/responsive-dialog.tsx`, `hooks/use-now.ts`
- `docs/{PRD,DB,Tech}.md`
