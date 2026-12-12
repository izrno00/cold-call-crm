# M2: Lists and CSV import — implementation plan

## Status

**All 4 tasks built.** The RLS scripts for tasks 1, 3 and 4 were run by the owner and reported done (2026-12-11). The browser check of a successful Merge (with the skipped rows on the merged list) passed in [M3 task 1](M3-leads-statuses-calls.md) (2026-12-11). **4 tasks, one agent/session each.** Run them in order: 1 → 2 → 3 → 4. Tasks 1 and 2 don't depend on each other, so they can also run in parallel. Each session ticks its own items here and in PRD §17.

- [x] **Task 1:** Lists page (schema, list table/cards, create, rename, delete, read-only list page)
- [x] **Task 2:** CSV parser, column mapping, website classifier, phone and hours parsing (pure `lib/`, unit tests)
- [x] **Task 3:** Import (preview, automatic skips, team-wide duplicate check, new or existing list, result summary, viewable skipped rows)
- [x] **Task 4:** Blank template download, CSV export, merge lists

### Deviations from the plan
_(each task adds its own here)_

**Task 1**
- **RLS script run by the owner, reported done (2026-12-11).** It is [supabase/tests/m2_task1_lists_leads_rls.sql](../supabase/tests/m2_task1_lists_leads_rls.sql) (creates 3 fake users and never commits: it ends with an error that reports one PASS/FAIL line per check). As in M1, the owner runs it in the SQL editor.
- **Sidebar fix outside `features/lists`:** the new dynamic route `/lists/[listId]` broke the build (`usePathname()` in `NavMain` outside `<Suspense>`), so [app-sidebar.tsx](../components/app-shell/app-sidebar.tsx) now wraps it in `<Suspense>` with a plain `Skeleton` fallback. Noted in Tech.md.
- `lists.owner_id` has `default auth.uid()` (not in the plan), so a manual insert can omit it. The RLS policy still requires `owner_id = auth.uid()`.
- Extra partial index `leads_locked_idx (list_id) where pending_transfer_id is not null` backs the lists delete policy. Also a `google_rating` 0–5 check.
- `leads_classify_guard` is security *invoker* (the plan didn't say). A list the caller can't see reads as missing, so inserting into someone else's list fails with `42501`.
- The pagination links are plain `<a>` (the generated `PaginationLink` renders one), so page changes do a full navigation.
- Checkbox column and selection bar are **not** rendered yet (the `checkbox` component is installed); task 4 adds them in front of the Name column.
- **Browser check method:** the user's `next dev` server crashed on the dynamic route with a Windows worker error (`static paths worker exited with code 3221225794`, i.e. 0xC0000142), so the checks ran against a production build (`next start` on port 3001, stopped afterwards). The 390 px check used a same-origin iframe, because resizing the window didn't change the viewport. Create, rename, delete (with the "2 Demo awaiting · 1 Sold" warning), pagination (55 temp leads, 50 + 5), empty states, dark and light (desktop) and 390 px all worked; the temporary list and leads were removed (0 lists and 0 leads left).

**Task 2**
- **No browser or RLS check:** this task has no UI and no DB changes. Lint, typecheck, build and `npm test` (144 tests, 10 new files) pass. Task 3 is the first to bundle these modules for the browser.
- **Delimiter detection:** `parseCsv` picks `,`, `;` or tab from the header line instead of Papa's `delimitersToGuess`. Papa's guess needs an average of 2+ fields per row, so a 2-column `;` file (e.g. a hand-made `name;phone` file) with a trailing newline was read as `,` and failed with "missing columns".
- **API shape for task 3:**
  - `readCsvFile(bytes)` does the size check, decoding and parsing in one call, and returns `{ ok, headers, rows }` or `{ ok: false, error }`.
  - Each row is `{ rowNumber, data: RawRow }`. `rowNumber` is the spreadsheet row (the header is row 1, and blank lines still count), so "row 3" matches Excel.
  - Extra error kinds: `too_large` (> 5 MB) and `unreadable` (a binary file such as a renamed .xlsx, or an unterminated quote).
  - `RawRow` keeps only the template columns plus `working_hours_csv_compatible`, which keeps the payload sent to the server small.
- `mapRow` returns `{ draft, skip, closed }`. `closed` is `"temporarily"` or `"permanently"`, for the "Closed temporarily" label. Skip precedence is `no_name` → `no_phone` → `closed`. `LeadDraft` uses the `leads` column names (snake_case) plus `rowNumber`, so task 3 can pass it to `jsonb_to_recordset` as it is.
- `findInFileDuplicates` returns `Map<rowNumber, { of, by: 'place_id' | 'phone' }>`. Only first occurrences register their keys. **Pass only the rows that will be imported** (not the auto-skipped ones), so a closed row doesn't make a later row a duplicate.
- **Classifier choices that the plan left open:**
  - `website_url` always holds the cleaned website, whatever its kind (a directory URL too), so an exported list re-imports the same.
  - `website_domain` is set only for kind `web`. Otherwise every social or booking lead would share `facebook.com`/`booksy.com` as its audit-matching domain.
  - Any non-social, non-directory link in the booking column counts as a booking link, and the booking column wins over a booking-platform website.
  - Explicit `facebook`/`instagram` columns win over links found in `website`/booking.
  - `cleanUrl` **rejects** URLs with credentials (so `mailto:a@b.hr` isn't read as the host `b.hr`), IP hosts and hosts without a TLD.
  - Besides `utm_*`, `igsh` and `fbclid`, it also drops `igshid`, `gclid` and `mibextid`.
- **Phones:** a cell with several numbers (`,`/`;` separated) uses the first valid one. Country names are resolved with `Intl.DisplayNames` (English), plus a few local aliases (`Hrvatska`, `Srbija`…).
- **Hours:**
  - An end at midnight becomes `24:00` (so `12:00 AM,12:00 AM` in the CSV-compatible column = 24 hours).
  - An overnight range keeps its end before its start, for M3 to interpret.
  - In `11-1PM` the start can't inherit PM (it would start after the end), so it becomes `11:00`.
  - A single unparseable value makes the whole JSON `null`, falling back to the CSV-compatible column. That avoids a wrong Open now.
- **CSV writing:**
  - `toCsv` also quotes values that contain commas, so re-importing can't mistake them for the delimiter.
  - `parseCsv` strips the export's `'` formula guard again, so exported lists re-import unchanged.
- Sample facts now pinned in tests:
  - 21 Web / 9 Social (6 FB, 3 IG) / 31 None
  - 51 rows with working hours
  - the closed rows are spreadsheet rows 40 and 62
  - the GT Detailing duplicate is row 9 → row 2
  - the raw and the Excel-resaved files map to identical drafts

**Task 3**
- **RLS script run by the owner, reported done (2026-12-11).** It is [supabase/tests/m2_task3_imports_rls.sql](../supabase/tests/m2_task3_imports_rls.sql) (2 fake users, rolled back, one PASS/FAIL line per check). It covers: no direct insert into `imports`; `find_duplicates` match info across users; the 2,000-key cap; `import_leads` into a new list, into the caller's own existing list, and its failures (someone else's list, a locked list, bad counts, bad reasons, blank names); leads owned by the caller with status `new`; file order; `anon` denied.
- **Two migrations**, not one: `20261211181728_imports.sql`, then `20261211182607_import_leads_keep_file_order.sql`. The browser check showed imported leads in random order: one transaction gives every row the same `now()`, so the list page's `created_at, id` order fell back to UUIDs. `import_leads` now sets `created_at = now() + n µs` per row.
- **`importLeads` input differs from the plan's `{ target, fileName, rows, skipped, total }`.** The browser sends **every** row as `{ rowNumber, data (raw template columns), include, override }`. The server builds both the leads and the skipped rows itself (`resolveImport`), and `total` is the row count, so the client can't fake skip reasons or counts. `override` marks a row ticked back in from Skipped ("import anyway"). A ticked row without it that the server now finds as a duplicate is skipped.
- **Shared pure module `lib/csv/import-plan.ts`** (+ 11 tests) holds the plan logic used by both the browser and the server: auto skips, lookup keys, team matches (a team match wins over an in-file duplicate), ticks → drafts + skipped rows, counts and reason labels.
- **`importLeads` redirects** with `redirect()` to `/lists/[id]?import=<importId>` instead of returning `{ listId, importId }` and calling `refresh()`. The destination renders in the same round trip. It returns an `ActionResult` only on errors. If nothing is left to import it returns an error, so no empty list is created.
- **`skipped_rows.match`** is `{ list, username }` for a team match **or `{ row }` for an in-file duplicate**, so "Duplicate in this file (row 2)" survives in the stored rows. A match in the user's own list reads "of you".
- **`find_duplicates`** returns one row per matched key, preferring the caller's own lead, then the newest. Both RPCs also require an active profile.
- **A row with no name can't be ticked back in** (the checkbox is disabled; `company` must not be blank). No phone and closed rows can.
- **Tabs** are by automatic classification. Unticking a row keeps it in To import, unchecked, and the summary line counts it as "unticked". The Import button is disabled while the duplicate check runs or after it fails (with Retry).
- **The header "select all" checkbox shows no partial state.** The generated shadcn checkbox renders the same check icon for `indeterminate`, which read as "all selected", so it's not passed.
- **The skipped rows load on demand** via the `loadSkippedRows` action when the sheet opens, trimmed to name/phone/business_status. The list page doesn't load up to 2,000 rows per import.
- **Imports into a list that's later deleted** stay in `imports` with `list_id = null` (on delete set null, as planned) and aren't shown anywhere.
- **No "Download blank template" yet** on import step 1 (task 4).
- **Browser check** (production build on port 3001, Chrome): raw sample → new list, 58 imported / 1 duplicate / 2 closed; Excel-resaved sample into the existing list (`?list=` preselected) → 59 duplicates + 2 closed; one duplicate ticked back in → "1 lead imported · 58 duplicates skipped"; result card, Imports section, skipped-rows sheet (right on desktop, bottom on mobile); errors for 2,001 rows, a missing `phone` column and a non-CSV file; a `;` file with a local-format phone matched by phone; the leave-page guard; dark + light on desktop, 390 px (iframe) for the wizard, list page and Lists page. Fixed during the check: the result card layout at 390 px and the sheet's height on desktop.
- **Test data left in the database:** the list "outscraper-raw" (59 leads) and its 2 `imports` rows, in the test account. Deleting them through MCP was declined. Delete the list from the Lists page; its imports are then orphaned (`list_id = null`), so remove them with `delete from public.imports where list_id is null;` in the SQL editor if you want them gone.

**Task 4**
- **Migration applied by the owner in the SQL editor.** The Supabase MCP refused [20261211190000_merge_lists.sql](../supabase/migrations/20261211190000_merge_lists.sql) twice, even after the owner approved it in chat, so the decline seems to come from the MCP server's own confirmation.
  - Checked afterwards: the function is `security definer` with `search_path=""`, executable by `authenticated` but not by `anon`.
  - The regenerated types match the `merge_lists` entry added by hand before the apply.
  - Advisors: lint 0029 for `merge_lists` (intended), plus the earlier notices.
  - There's no row in `supabase_migrations.schema_migrations` unless the owner inserts it (`20261211190000`, `merge_lists`).
  - Running the RLS script in the same editor tab as the migration re-ran `create function` (`42723 already exists`). Run the script on its own.
- **RLS script run by the owner, reported done (2026-12-11):** [supabase/tests/m2_task4_merge_export_rls.sql](../supabase/tests/m2_task4_merge_export_rls.sql) (3 fake users incl. an admin, rolled back, one PASS/FAIL line per check). It covers:
  - `merge_lists` failures: another user's list, a missing list, 1 list, the same list twice, no lists, a locked lead, a blank or 101-character name. Also that failed merges change nothing.
  - the happy path: a `merge` list with a trimmed name and no sent_by/note; leads moved with their statuses; imports and skipped rows moved; source lists deleted; other lists untouched.
  - the export's reads: foreign ids give no lists and no leads, even for the admin, who can read another user's `demo_awaiting` lead.
  - the admin can't merge others' lists, and `anon` is denied.
- **`merge_lists` details the plan left open:**
  - at most 100 lists per merge, matching the export's id cap
  - nulls and repeated ids are dropped before the "2 or more" check
  - source lists are locked `for update` in id order (no deadlocks between concurrent merges)
  - `42501` for a list that isn't the caller's, `55000` for a locked lead
- **Export:**
  - Ids are validated as uuids, de-duplicated and capped at 100. With nothing valid, or nothing owned, the route returns 404.
  - Lists keep the order of `ids`; leads are ordered by `created_at, id` and read in pages of 1,000.
  - `country_code` and `business_status` are written **empty** (not stored). The phone still re-normalizes from `country`.
  - `Content-Disposition` carries both an ASCII `filename=` (diacritics stripped, `đ` → `d`) and an RFC 5987 `filename*=UTF-8''…` with the real name. Unsafe file-name characters become spaces, capped at 80 characters.
  - The file date and `callback_at` use `profiles.timezone`, falling back to Europe/Zagreb.
- **Export buttons are plain `<a href>` links** (route handlers aren't client-navigable). The ⋯ menu item reads **"Export CSV"**; the list page header and the selection bar say "Export".
- **Merge UI:**
  - The Lists table is now a client component (`lists-view.tsx`) fed by the server `ListsTable`.
  - The selection drops lists that disappear after a refresh.
  - The header checkbox has no partial state (same reason as task 3).
  - The merge dialog's name field starts empty.
  - After a merge, the new list is scrolled into view and highlighted for 4 s.
  - On phones the selection bar's Clear is icon-only (with a screen-reader label), so the bar fits on one line.
- **The Lists page is labelled "Leads"** in the sidebar, page title and browser tab (owner, 2026-12-11). The URL stays `/lists`, and "list" is still the word for the items (Create list, Import list, All lists). Noted in PRD §7.1 and §14.
- The migration history row for `merge_lists` was inserted by the owner, so the MCP migration list is in step.
- **`lib/status.ts` now imports `database.types` by a relative path**, so Vitest can load it from `lib/csv/export.ts` (no `@/` alias in tests, see Tech.md).
- **Download template** is a ghost button on the Lists header and a link-style button under the drop zone on import step 1.
- **Browser check** (production build on port 3001, Chrome):
  - **Template:** the blank template was captured from the button: `callscan-template.csv`, a BOM, `;`, and all 18 columns. No file was saved to disk.
  - **Filled template:** a filled-in template (`;`, BOM, `č/ž/đ`, decimal-comma ratings, owner_name/email, an IG website + Zoyya booking, an FB column) imported as a new list: 3 imported.
  - **Export (checked with `fetch`, so nothing was downloaded):**
    - the content, the headers, and 404 for foreign or invalid ids
    - several lists: one file with the `list` column and the generic file name
  - **Re-import:** re-importing the export flagged all 3 rows as duplicates ("in template-filled of you"). Ticking them back in and exporting the new list showed owner_name, email, ratings and booking unchanged.
  - **Selection and merge:** the selection bar, select all, Merge disabled with 1 list, the merge dialog and its validation. Submitting gives the "Couldn't merge the lists" toast, because the RPC doesn't exist yet. A successful merge, the highlight and skipped rows on a merged list were checked later, in M3 task 1.
  - **Themes and widths:** dark and light on desktop; 390 px (iframe) for the Lists cards with the bar, the merge dialog, the list page header and import step 1.
  - **Fixed during the check:** the template link was stretched by `Field` (now wrapped), and the bar wrapped at 390 px.
  - **Not done:** opening an export in Excel. Diacritics and columns were checked in the bytes (BOM + UTF-8), not in Excel.
- **Test data left in the database** (the test account): the lists "template-filled" and "template-filled-export" (3 leads each) and their 2 `imports` rows. They're handy for trying Merge (merging moves both imports to the new list). Delete the lists from the Lists page afterwards; orphaned imports can be removed with `delete from public.imports where list_id is null;`.

---

## Context

M0 and M1 are done: the app shell, auth, invites, settings, `profiles`, all enums, `is_admin()`. The Lists page is still a "Coming soon" stub ([app/(app)/lists/page.tsx](../app/(app)/lists/page.tsx)). M2 creates the first business data: **lists and leads**, filled from Outscraper Google Maps CSV exports. M3 then adds statuses and calls on top of these leads. The schema created here (`lists`, `leads`, `imports`) is final, so M3–M6 don't need to rework it.

### Owner decisions (M2 Q&A, 2026-12-11)
1. **Samples** are in `docs/samples/outscraper-raw.csv` and `docs/samples/outscraper-excel-resaved.csv`. Build and test against them (findings below).
2. **Read-only list page** `/lists/[listId]` in M2: company, phone, website badges, type, city and status, with plain pagination (50 per page). M3 replaces it with the full lead table.
3. **Lists page:** a table on desktop and cards on mobile, with checkboxes (for Merge/Export) and a "⋯" menu per row (Rename, Delete, Export, Import into this list).
4. **Import destination:** **New list** (name) **or Existing list** ("Import into this list"). **No merge during import** (owner, follow-up answer); merge is only on the Lists page.
5. **Phones:** `libphonenumber-js`, using the row's country (`country_code`, then `country`), falling back to HR. Numbers it can't parse are kept as entered, with `phone_normalized = null`, and are only checked for duplicates by `place_id`.
6. **Limits:** at most **2,000 rows** and **5 MB** per file, with a clear error above that.
7. **Delete list:** a confirmation that shows the lead count and **warns, with counts, about leads in Demo awaiting / Demo sent / Pending payment / Sold**. Deleting is still allowed. Dials, sales and commission records stay.
8. **Merge:** select 2 or more lists on the Lists page and give the merged list a new name. The merged list drops "Sent by" and the sender's note. The source lists' **imports (skipped rows) move to the merged list**.
9. **Export:** `;` delimiter, UTF-8 **BOM**, decimal commas, file name `<list-name>-YYYY-MM-DD.csv`. Columns: the template columns plus `status, notes, call_count, callback_at, demo_link, agreed_price`.
10. **Template:** contains every mapped column, including `owner_name, email, facebook, instagram`. The import reads these columns when present, so an exported list can be re-imported without losing data. Status and the other export-only columns are **ignored** on import: imported leads are always New.

### Sample file findings (they shape task 2)
- **Both files are comma-delimited UTF-8 without a BOM**, 61 rows and 63 columns. Excel re-saving only changed `TRUE/FALSE` capitalisation and turned `cid`/`reviews_id` into scientific notation (`1,55E+19`). Those columns are ignored. Other Excel locales can still produce `;` delimiters, a BOM or **Windows-1250** encoding (Croatian Excel's plain "CSV" option), so all of these are handled.
- `rating` uses **decimal commas even in the raw export** (`4,2`). `reviews` is an integer.
- `phone` looks like `+385 99 783 8140`. **The same phone appears twice with different `place_id`s** (two listings of "GT Detailing"). This is the in-file phone-duplicate test case.
- `business_status`: 59 `OPERATIONAL`, 2 `CLOSED_TEMPORARILY`.
- **`working_hours`** is JSON: `{"Monday": ["9AM-5PM"], …, "Sunday": ["Closed"]}`. Values seen: `Open 24 hours`, `Closed`, `8AM-4PM`, `8:30AM-4:30PM`, and **`4-8PM`** (the start inherits PM from the end). 10 rows are empty. A fallback column `working_hours_csv_compatible` (`Monday,9AM,5PM|…`) leaves closed days out.
- **`website`** (30 of 61 empty) includes:
  - Facebook and Instagram URLs, **percent-encoded** (`profile.php%3Fid%3D…`) and sometimes **double-encoded** (`Mati%25C4%2587…`), with tracking params (`igsh`, `utm_source`)
  - a `mojkvart.hr` directory URL with junk appended
  - a site builder subdomain (`*.mydurable.com`, which counts as Web)
- `booking_appointment_link` and `reservation_links` are empty in this sample. Unit tests use synthetic rows for them.
- **No email/social add-on columns** in the sample, so PRD open question #2 stays open.
- Ignored columns that might be useful later: `country_code` (used only for phone parsing) and `time_zone` (lead timezones are out of scope).

---

## Rules for every task (each session reads this first)

- Read [AGENTS.md](../AGENTS.md), PRD §7, DB.md §2.3–2.5, §4 and §6, and Tech.md §2–3. Read the relevant guide in `node_modules/next/dist/docs/` before writing Next code. In Next 16, `params` and `searchParams` are Promises, `cacheComponents` is on, and cookie reads go inside `<Suspense>`.
- **DB work:** load the `supabase` and `supabase-postgres-best-practices` skills, then:
  - apply migrations with the Supabase MCP `apply_migration` and save the same SQL in `supabase/migrations/<ts>_<name>.sql`
  - regenerate `lib/supabase/database.types.ts`
  - run the advisors (security and performance)
  - add a row to the DB.md Migration log and update the affected DB.md sections
- **RPCs:** `security definer`, `set search_path = ''`, validate `auth.uid()`, revoke `execute` from `public` and `anon`, and grant it to `authenticated`.
- **UI:** shadcn components only (Base UI `render` prop, not `asChild`), Remix icons, semantic tokens. Check `components/ui/` first and add missing components with the shadcn MCP or CLI. Forms use `Field` + react-hook-form + zod. Empty states use `Empty`, loading uses `Skeleton`, toasts use Sonner. Empty fields show a muted "No data".
- **Code patterns to reuse:**
  - `features/<module>/{actions,queries,schemas}.ts` + `components/`, the way it's done in [features/invites/](../features/invites/)
  - `ActionResult` ([lib/action-result.ts](../lib/action-result.ts))
  - `getCurrentUser()` ([lib/auth.ts](../lib/auth.ts))
  - `refresh()` from `next/cache` after writes
  - `PageHeader`, `StatusBadge`, `WebsiteBadge` ([components/](../components/))
  - labels from [lib/status.ts](../lib/status.ts)
- **Definition of done for each task:**
  - `npm run lint`, `npx tsc --noEmit`, `npm run build` and `npm test` pass
  - checked in the browser: dark + light, desktop + 390 px
  - new tables and RPCs checked against RLS with a caller account: a **rolled-back** SQL script that impersonates a caller (`set local role authenticated` + `request.jwt.claims`). Ask the owner before running it through MCP, or hand it to them for the SQL editor, as in M1.
  - docs updated, and the status ticked here and in PRD §17
- **Never commit, push or create branches.** The owner does git on `main`.
- Before the final message, do the Next.js agent-feedback reporting pass from AGENTS.md.

---

## Task 1: Lists page

**Goal:** the `lists` and `leads` tables exist with their final shape and RLS. A user can create, rename and delete lists, and open a read-only list page.

### 1.1 Migration `<ts>_lists_leads.sql`
- **`lists`** as in DB.md §2.3:
  - `name` check `char_length(btrim(name)) between 1 and 100`
  - `source list_source not null default 'manual'`
  - `sent_by` FK → profiles
  - `transfer_id uuid` with **no FK yet**: `transfers` arrives in M6, which adds the FK
  - index `(owner_id, created_at desc)`
- **`leads`** as in DB.md §2.5, with **all** columns now (status, demo, follow-up and counter columns included, so M3 needs no ALTER):
  - the five check constraints
  - `company` not blank
  - `pending_transfer_id uuid` with **no FK until M6**
  - the DB.md indexes (`place_id` and `phone_normalized` are needed for duplicate checks in task 3)
- Triggers:
  - `set_updated_at` on both tables
  - `leads_classify_guard` (before insert/update): sets `owner_id` from the list's owner and clears `lost_reason` unless the status is `lost`
- RLS (DB.md §4):
  - `lists`
    - select / update / delete: owner only
    - delete is blocked while any of the list's leads has `pending_transfer_id`
    - insert: `owner_id = auth.uid() and source = 'manual' and sent_by is null and transfer_id is null`. Imports and merges go through RPCs.
    - column grants: insert `name` (and `owner_id`, `source`); update `name` only
  - `leads`
    - select: owner, plus the admin's policy for `status in (demo_awaiting, demo_sent, pending_payment, sold) or follow_up_at is not null`
    - insert: owner, into their own list
    - update / delete: owner, only when `pending_transfer_id is null`
    - column grants as in DB.md §2.5: status, counter, follow-up and transfer columns are **not** writable
  - nothing for `anon`
- **View `list_summaries`** (`security_invoker = true`): `lists.*`, `lead_count`, and `sent_by_username`.

### 1.2 Feature code: `features/lists/`
- `schemas.ts`: `listNameSchema` (trim, 1–100 characters). Duplicate list names are allowed.
- `queries.ts` (server-only, RLS client):
  - `listLists()` from `list_summaries`, newest first
  - `getList(id)` (returns null if it isn't visible, so the page calls `notFound()`)
  - `listLeadsPage(listId, page)`: `.range()` + `count: 'exact'`, 50 per page, ordered by `created_at, id`
- `actions.ts`:
  - `createList(name)` (source `manual`)
  - `renameList(id, name)`
  - `getListDeleteSummary(id)`: lead count + counts of the active statuses (count in JS, as lists are small)
  - `deleteList(id)`
  - each returns `ActionResult` and calls `refresh()`

### 1.3 UI
- **Install with shadcn:** `dialog`, `pagination`, `checkbox`. Checkbox is used in task 3/4, but it's added now so the table layout is final.
- **[app/(app)/lists/page.tsx](../app/(app)/lists/page.tsx):**
  - `PageHeader` with a **Create list** button. Tasks 3 and 4 add *Import list* and *Download template* next to it.
  - Then `<Suspense>` + skeleton around `ListsTable`.
- **`features/lists/components/lists-table.tsx`:**
  - Desktop table: name (link), leads, date added, and the muted **"Sent by [username]"** label with the note (data only exists from M6, but render it now).
  - Below `md`, the same data as cards. Use CSS breakpoints, not JS.
  - "⋯" `DropdownMenu` per row: **Rename**, **Delete**.
  - Leave room for a checkbox column and a selection bar (added in task 4).
  - `Empty` state: "No lists yet", with Create list. Task 3 adds Import.
- **Dialogs:**
  - `create-list-dialog.tsx` and `rename-list-dialog.tsx`: `Dialog` + `Field` + RHF/zod. Server field errors go through `ActionResult.field`.
  - `delete-list-dialog.tsx`: `AlertDialog`. It loads the summary when it opens and shows: "Delete *Osijek salons* and its 143 leads?", plus a warning line per active status that has leads (e.g. "2 Demo awaiting · 1 Sold"), plus "Calls and sales stay in your stats."
- **`app/(app)/lists/[listId]/page.tsx`** (read-only, decision 2):
  - Header: the list name, lead count, and the same ⋯ actions (Rename, Delete → back to `/lists`).
  - Leads table: company, phone (a `tel:` link on mobile), website badges, type, city, status (`StatusBadge`).
  - Cards on mobile. `Pagination` via `?page=`.
  - `Empty` state: "No leads in this list yet". Task 3 adds the Import button.
- **Shared components** (reused in M3):
  - `components/lead-website-badges.tsx`: the `website_kind` badge, plus a **Booking** badge when `booking_url` is set and the kind isn't already `booking`. Each badge links to its URL (`target=_blank`, `rel=noopener`).
  - `components/no-data.tsx`: a muted "No data".

### 1.4 Verify and document
- RLS script, as a caller:
  - sees only their own lists and leads
  - can't insert a list with `source='import'`, or a lead into someone else's list
  - can't update `status` or `call_count`
  - can't delete a list with a locked lead (set `pending_transfer_id` as the postgres role inside the transaction)
  - the admin sees another user's `demo_awaiting` lead but not their `new` lead
  - `anon` is denied
- Browser: create, rename and delete a list (delete warning shown using leads inserted temporarily via SQL for the owner's account, removed afterwards), pagination on the list page, empty states, dark/light, 390 px.
- Docs:
  - DB.md: §2.3, §2.5 and §3 marked applied, the M6 FK note, migration log
  - PRD §17: tick the first M2 item

---

## Task 2: CSV parser, column mapping and website classifier (pure, tested)

**Goal:** framework-free `lib/` modules that turn a CSV file's bytes into lead drafts plus skip reasons, and lead rows back into CSV. All of it has Vitest tests and uses the sample files as fixtures. **No UI and no DB changes.** Type-only imports from `database.types.ts` are fine.

### 2.1 Dependencies
`npm i papaparse libphonenumber-js` and `npm i -D @types/papaparse`. Add both to the Tech.md dependency table. `papaparse` is already listed there; set its status to installed.

### 2.2 Modules
- **`lib/website/`**
  - `hosts.ts`, lists that can be extended:
    - `SOCIAL`: facebook.com, fb.com, m.facebook.com, instagram.com, instagr.am
    - `BOOKING`: zoyya, lime-booking, planator, booksy, fresha, treatwell
    - `DIRECTORY`: mojkvart.hr, polomap, goinfoweb
    - An entry without a dot matches that name under any TLD.
  - `normalize.ts`:
    - `cleanUrl(raw)`: trim, percent-decode until stable (at most 2 passes, safely), add `https://` when the scheme is missing, parse with `URL`, drop `utm_*`/`igsh`/`fbclid`. Returns `null` for garbage.
    - `normalizeDomain(url)`: lower-case host without `www.` and without the path (also used for audit matching in M8).
  - `classify.ts`: `classifyWebsite({ website, booking })` → `{ websiteKind, websiteUrl, websiteDomain, bookingUrl, facebookUrl, instagramUrl }`, following PRD §7.4:
    - social → kind `social`, and the link is copied to the FB/IG field
    - booking platform → kind `booking`, with `bookingUrl` = that URL
    - directory or empty → kind `none`
    - anything else → kind `web`
    - The booking column is classified the same way: a social link goes to FB/IG, a booking URL goes to `bookingUrl`.
    - A booking link with no website → kind `booking`.
- **`lib/phone.ts`:** `normalizePhone(raw, country?)` → E.164 or `null`. `country` takes an ISO-2 code or a country name (`Croatia` → HR). Defaults to HR. Uses `libphonenumber-js/min`.
- **`lib/hours.ts`:** `parseWorkingHours(json?, csvCompatible?)` → `WorkingHours | null`.
  - Output shape: `{ mon: [["09:00","17:00"]], …, sun: [] }`
  - `Open 24 hours` → `[["00:00","24:00"]]`; `Closed` → `[]`
  - Handles `4-8PM` (the start inherits the meridiem), `8:30AM`, `12PM`/`12AM`, and several ranges per day
  - Falls back to the `|`-separated column
  - Also accepts the app's own normalized JSON, so exported files re-import
  - Unknown input → `null`
  - Open now / Closed is **M3**; only parsing here.
- **`lib/csv/`**
  - `columns.ts`:
    - `TEMPLATE_COLUMNS`: `name, phone, website, booking_appointment_link, type, city, country, country_code, location_link, place_id, working_hours, rating, reviews, business_status, owner_name, email, facebook, instagram`
    - `EXPORT_EXTRA_COLUMNS`: `status, notes, call_count, callback_at, demo_link, agreed_price`
    - `REQUIRED_COLUMNS`: `name, phone`
    - Every other column is ignored, `working_hours_csv_compatible` included; that one is read only as the hours fallback.
  - `read.ts`: `decodeCsvBytes(bytes)` + `parseCsv(text)`.
    - Decoding: UTF-8 (fatal), falling back to `windows-1250`, with the BOM stripped.
    - Parsing: Papa with `delimitersToGuess: [',', ';', '\t']` and `skipEmptyLines`.
    - Headers are matched case-insensitively with surrounding spaces trimmed.
    - Returns `{ rows: RawRow[], headers }` or an error: `missing_columns` (which ones), `empty`, `too_many_rows` (> 2,000).
    - `MAX_FILE_BYTES = 5 MB` and `MAX_ROWS = 2000` are exported constants.
  - `map-row.ts`: `mapRow(raw, rowNumber)` → `{ draft: LeadDraft, skip: 'no_name' | 'no_phone' | 'closed' | null }`.
    - `LeadDraft` holds the insertable lead fields plus `rowNumber`.
    - Numbers use decimal commas: rating `4,2` → 4.2, and the rating must be between 0 and 5.
    - `business_status` `CLOSED_TEMPORARILY` or `CLOSED_PERMANENTLY` → skip `closed`.
    - An empty phone → skip `no_phone`.
    - A blank `name` → skip `no_name`. It counts as invalid, like `no_phone` and `closed`.
    - Whitespace is trimmed, and each field is capped at a sane length.
    - The function is **deterministic**: task 3 runs it again on the server.
  - `dedupe.ts`: `findInFileDuplicates(drafts)` → for each later row, the earlier row it duplicates, by `place_id` first and then `phone_normalized`.
  - `write.ts`: `toCsv(columns, rows)`.
    - `;` delimiter, `\r\n` line endings, UTF-8 BOM prefix, quoting.
    - Decimal commas for numbers.
    - CSV-injection guard: prefix `'` when a value starts with `=`, `@`, a tab or a CR, or with `+` or `-` that isn't followed by a digit, so phones stay intact.
  - `template.ts`: `blankTemplateCsv()`, the header row only, via `toCsv`.

### 2.3 Tests: `*.test.ts` next to each module
- **Fixtures:** read `docs/samples/*.csv` with `fs`. Assert:
  - 61 rows
  - 2 `closed` skips
  - 1 in-file phone duplicate (GT Detailing)
  - expected counts of Social, Web and None
  - the mojkvart row → `none`
  - the double-encoded Facebook URL decoded
  - a rating `4,2` → 4.2
  - working hours parsed for both `4-8PM` and `Open 24 hours`
  - **the raw and Excel-re-saved files produce identical drafts**
- **Synthetic:** a `;` + BOM file, a Windows-1250 file with `č/ž`, a missing `phone` header, blank lines, a booking platform as the website, web + booking (both kinds), social in the booking column, a phone without `+` (HR default), an unparseable phone, more than 2,000 rows, and `toCsv` round-trip through `parseCsv` (including the injection guard and decimal commas).

### 2.4 Document
- Tech.md: dependencies, and the `lib/csv`, `lib/website`, `lib/phone.ts` and `lib/hours.ts` entries marked as present.
- PRD §7.2: add the encoding/limits note (2,000 rows / 5 MB; UTF-8 or Windows-1250).
- PRD §17: tick the second M2 item.

---

## Task 3: Import (preview, duplicates, result, skipped rows)

**Depends on** tasks 1 and 2.

### 3.1 Migration `<ts>_imports.sql`
- **`imports`** as in DB.md §2.4:
  - `list_id` FK → lists, on delete set null
  - `skipped_rows jsonb` holding `[{ row, reason: 'duplicate'|'no_phone'|'no_name'|'closed'|'unticked', match?: { list, username }, data }]`
  - RLS: owner select/delete; no direct insert
  - index `(list_id, created_at desc)`
- **`find_duplicates(p_place_ids text[], p_phones text[])`** → `table(key text, kind text, list_name text, owner_username text)`:
  - security definer
  - team-wide
  - returns match info only, never lead data
  - caps array length at 2,000
- **`import_leads(p_target jsonb, p_file_name text, p_rows jsonb, p_skipped jsonb, p_total int)`** → `jsonb { list_id, import_id }`:
  - `p_target` is `{ "mode": "new", "name": … }` or `{ "mode": "existing", "list_id": … }`. With `existing`, the caller must own the list and it must have no locked leads.
  - Inserts **only the template fields** (from `jsonb_to_recordset`) with `owner_id = auth.uid()` and status `new`.
  - Inserts the `imports` row: counts from `p_skipped` reasons, `invalid_count` = no_phone + no_name + closed.
  - One transaction; at most 2,000 rows.
  - DB.md's signature is changed to this one.

### 3.2 Server side: `features/import/`
- **`next.config.ts`:** `experimental.serverActions.bodySizeLimit: '4mb'`. The default is 1 MB, and the client sends up to 2,000 rows. Note it in Tech.md.
- **`schemas.ts`:** zod for the target and for raw template rows (strings only, length-capped, at most 2,000).
- **`actions.ts`:**
  - `checkDuplicates({ placeIds, phones })` calls the `find_duplicates` RPC.
  - `importLeads({ target, fileName, rows, skipped, total })`:
    1. Validates the input.
    2. **Runs `mapRow` again on the server** for every row, so the client can't fake the classification.
    3. Runs `find_duplicates` again for rows that weren't explicitly "imported anyway"; rows that became duplicates since the preview move to skipped.
    4. Calls the RPC.
    5. Calls `refresh()`.
    6. Returns `{ listId, importId }`.
- **`queries.ts`:** `listImports(listId)` and `getImport(id)` (skipped rows).

### 3.3 UI
- **Install with shadcn:** `tabs`, plus `progress` if needed. `radio-group` and `select` already exist.
- **Route `app/(app)/lists/import/page.tsx`**, where `?list=<id>` preselects an existing list. It renders the client component `features/import/components/import-wizard.tsx`.
- **Step 1, file and destination:**
  - A file input (`.csv`) with drag and drop.
  - `RadioGroup` with two choices:
    - **New list**: name, defaulting to the file name without its extension.
    - **Existing list**: a `Select` of the user's lists.
  - Errors are shown inline: too big, too many rows, missing columns (by name), empty file, unreadable file.
  - The file is parsed **in the browser** with `lib/csv`.
- **Step 2, preview:**
  - Summary line: "61 rows · 58 to import · 1 duplicate · 2 closed".
  - `Tabs` **To import (N)** / **Skipped (M)**. The table has a checkbox, row #, company, phone, website badges, type and city, plus the reason in the Skipped tab: "Duplicate · in *Osijek salons* of *ivan*", "Duplicate in this file (row 3)", "No phone", "Closed temporarily".
  - Select all per tab. Ticking a skipped row imports it anyway; unticking a row skips it as `unticked`.
  - 50 rows per page, cards on mobile.
  - The duplicate check runs right after parsing (rows show a spinner until it's done).
  - **Import N leads** button with a pending state and a Back button.
  - Leaving the page with a parsed file asks for confirmation (`beforeunload`).
- **Result:** redirect to `/lists/[id]?import=<importId>`. The list page shows a dismissible card: "**N leads imported · M duplicates skipped · K skipped (no phone/closed)**", with **View skipped rows**.
- **Skipped rows, viewable later:**
  - The list page gets an **Imports** section: date, file name, counts, View skipped rows.
  - View skipped rows opens a `Sheet` (from the right on desktop, from the bottom on mobile) with each row's company, phone and reason.
- **Entry points:**
  - **Import list** on the Lists header and in its empty state
  - **Import into this list** in the list ⋯ menu and in the list page header and empty state

### 3.4 Verify and document
- RLS script:
  - a caller can't insert into `imports` directly
  - `import_leads` with an `existing` list owned by someone else fails
  - `find_duplicates` returns only match info, including matches in another user's list
  - leads created by the RPC belong to the caller
  - `anon` is denied
- Browser:
  - import both sample files: the second import shows all rows as duplicates of the first
  - import into an existing list
  - tick a duplicate back in
  - view skipped rows later
  - error cases (a wrong file, more than 2,000 rows)
  - dark/light, 390 px
- Docs:
  - DB.md: §2.4, the `find_duplicates`/`import_leads` signatures, migration log
  - PRD §7.2: destination options, Windows-1250, the "Duplicate in this file" reason, `no_name`
  - PRD §17: tick the third M2 item

---

## Task 4: Blank template, export, merge

**Depends on** tasks 1–3.

### 4.1 Migration `<ts>_merge_lists.sql`
**`merge_lists(p_list_ids uuid[], p_name text)`** → `uuid`. In one transaction it:
1. Checks that the caller owns every list, that there are 2 or more distinct lists, that none has a locked lead, and that the name is valid.
2. Creates the new list (`source = 'merge'`, with no `sent_by` or `note`).
3. Moves the leads (`list_id`).
4. **Moves `imports.list_id`** to the new list.
5. Deletes the source lists.

### 4.2 Template and export
- **Download template:** a client button that builds a Blob from `blankTemplateCsv()` and saves it as `callscan-template.csv`. It appears on the Lists page header and on import step 1 ("Download blank template").
- **Export:** route handler `app/(app)/lists/export/route.ts`, `GET ?ids=<id>[,<id>…]`.
  - Uses the RLS server client. Ids the user doesn't own return nothing, and a 404 if none are left.
  - Builds the CSV with `toCsv(TEMPLATE_COLUMNS + EXPORT_EXTRA_COLUMNS, …)`:
    - `status` as its label (e.g. "Call later")
    - `working_hours` as the normalized JSON
    - `callback_at` as `YYYY-MM-DD HH:mm` in the user's `profiles.timezone`
    - money and rating with decimal commas
  - Several lists go into **one file** with an extra first column `list`.
  - Response: `Content-Disposition: attachment; filename="<list-name>-YYYY-MM-DD.csv"`, or `callscan-export-YYYY-MM-DD.csv` for several lists, with the name made safe for file names.
  - Read the Next 16 route-handler guide first.
  - Entry points: **Export** in the list ⋯ menu, the list page header, and the selection bar.

### 4.3 Merge UI
- Lists table: a checkbox column (with select all) and a **selection bar**: "N selected · Merge · Export · Clear". On mobile it sticks to the bottom.
- **Merge** is enabled when 2 or more lists are selected. It opens a `Dialog`:
  - the selected names and the total number of leads
  - a required **new name**
  - a note: "The old lists will be removed. 'Sent by' labels are dropped."
  - on confirm: `mergeLists` action → toast → the selection clears and the new list is highlighted
- The action lives in `features/lists/actions.ts` (`mergeLists`), with the RPC behind it.

### 4.4 Tests, verification and docs
- Unit tests: the export row builder (status label, timezone formatting, decimal commas, filename sanitising) in `lib/`, kept pure.
- RLS script:
  - `merge_lists` with another user's list fails
  - fewer than 2 lists fails
  - a locked lead blocks the merge
  - imports follow the merged list
  - the export route returns nothing for foreign ids
- Browser:
  - download the template, then fill it in Excel and re-import it
  - export a list, open it in Excel (diacritics and columns are correct), re-import it: all rows are flagged as duplicates, and email/owner_name come back
  - merge 2–3 lists; the skipped rows are still viewable on the merged list
  - dark/light, 390 px
- Docs:
  - DB.md: §6 `merge_lists`, migration log
  - PRD §7.1: the merge/export details from the decisions
  - PRD §17: tick the fourth M2 item, and close M2 here when everything is done

---

## Verification (milestone, at the end of task 4)

End to end as a caller and as the admin:
1. Create an empty list.
2. Import `outscraper-raw.csv` as a new list (58 imported, 1 duplicate, 2 closed).
3. Import `outscraper-excel-resaved.csv` into an existing list (all duplicates).
4. Tick 1 duplicate back in.
5. View the skipped rows.
6. Rename the list.
7. Export it and re-import the export.
8. Merge the lists.
9. Delete a list (the active-status warning is shown when leads were moved to those statuses via SQL).

Every task: lint, typecheck, build, tests, RLS scripts, dark/light at desktop and 390 px.

## Risks and notes
- **Server Action body limit:** 2,000 rows can exceed 1 MB, hence the 4 MB limit. If the real payload is close to that, send only the needed template fields, which are already the only ones sent.
- **Duplicate matches reveal other users' list names and usernames.** This is accepted by the PRD (§7.2). `find_duplicates` never returns lead data.
- **`transfer_id` and `pending_transfer_id`** have no FK until M6. They're noted in DB.md, so M6 adds the FKs.
- PRD **open question #2** (the add-on column names) stays open: the sample has none. The template's `email/facebook/instagram` columns are the app's own names.
- **Open point for the owner:** `docs/requirements-qa.md` is missing but is linked from AGENTS.md and the PRD. Restore it from the notes or remove the links. This isn't blocking M2.

## Critical files
- `supabase/migrations/<ts>_lists_leads.sql`, `<ts>_imports.sql`, `<ts>_merge_lists.sql`; `lib/supabase/database.types.ts` (regenerated)
- `lib/csv/*`, `lib/website/*`, `lib/phone.ts`, `lib/hours.ts` (+ tests)
- `features/lists/*`, `features/import/*`
- `app/(app)/lists/page.tsx`, `app/(app)/lists/[listId]/page.tsx`, `app/(app)/lists/import/page.tsx`, `app/(app)/lists/export/route.ts`
- `components/lead-website-badges.tsx`, `components/no-data.tsx`
- `next.config.ts` (body size limit), `package.json`
- `docs/PRD.md`, `docs/DB.md`, `docs/Tech.md`, `tasks/M2-lists-import.md`
