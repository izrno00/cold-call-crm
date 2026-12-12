# M4: Dashboard — implementation plan

## Status

Run in order, 1 → 4, one agent session each. Each task builds on the one before it.

- [ ] **Task 1:** Database functions, stat cards, refresh rules, test data script
- [ ] **Task 2:** Comparison graph (metric and period selectors, cumulative, faded remainder)
- [ ] **Task 3:** Overdue callbacks, Call later today, Follow-ups, Recent activity, lead side panel
- [ ] **Task 4:** Admin Me / Team switch; milestone check

### Deviations from the plan
_(each task adds its own here)_

---

## Context

M3 gave callers the lead table and created the call log (`status_changes`), but `/dashboard`, the page everyone lands on after login, still says "Coming soon". M4 makes it answer two questions: **how am I doing this month**, and **who do I have to call today**. Callers can record calls from it without opening a list, and the admin can switch between their own numbers and the team's.

Approved by the owner on 2026-12-12. The decisions below are in PRD §6, and the earnings summary has moved to M5 in PRD §17. Each task starts in its own session when the owner says so.

### Owner decisions (M4 Q&A, 2026-12-12)
1. **Sales and earnings:** the Sales card and the Sales graph metric exist now and show 0. The earnings summary moves to M5, with the sales and commission tables.
2. **Test calls** already in the database stay while we build. At the end the owner gets a short SQL script to clear them.
3. **Opening a lead:** a side panel on the dashboard (bottom sheet on mobile) with the same details as the expanded row, plus a link to its list.
4. **Recording calls** works from the dashboard: same status menu, pop-ups and 10-second Undo. After a pick the item stays until the Undo time ends, then leaves. Cards and graph update too.
5. **Callback missed earlier today:** the card counts it (it counts every uncalled callback scheduled for today). In the lists it appears only under Overdue. The card has a second line such as "3 overdue", including earlier days.
6. **Three separate sections:** Overdue callbacks (hidden when empty), Call later today (by time), Follow-ups (overdue first). Each shows 5 items with company, phone, time and status. **"Show all (12)" opens a panel from the right** (bottom sheet on mobile) with the whole list.
7. **Recent activity:** calls only, the latest 6, with company, status and "5 min ago". A deleted lead shows its name but can't be clicked.
8. **Team:** cards and graph are totals for everyone, including deactivated users. Recent activity shows everyone's calls with the username; callers' leads can't be opened. Callbacks and follow-ups are always the admin's own, labelled "Yours". Default: Me.
9. **Comparison:** opens on Dials and Month. Today's calls are included. The axis runs to the end of the longer month and each line stops at its own last day. A line above the graph says "84 dials, 12 more than by this day last month". The first three cards show the same comparison in small text.
10. **Freshness:** no live updates. The page reloads its data after the user's own picks, and on return to the page or the browser tab. Overdue labels update every minute. Metric, period and Me / Team are in the URL; opening Dashboard from the sidebar gives the defaults.

**Follows from 5 and 8 (approved with the plan):** in Team mode the "Call later today" card also counts everyone's callbacks. The database returns only the two numbers, never the callers' leads. The list below still shows only the admin's own, so the two can differ; the "Yours" label explains why.

### Technical choices that apply to all tasks
- **One daily series feeds the cards and the graph.** `dashboard_daily(p_scope)` returns one row per day from the 1st of last month to today: `day, dials, positives, sales` (at most 62 rows). That covers this and last month, and this and last week. Totals, running sums and comparisons are pure, tested TypeScript, so switching metric or period needs no request. This **replaces** `dashboard_cards` and `dashboard_series` planned in DB.md §6.
- **The database decides what "today" is** (the viewer's `profiles.timezone`): the last row's `day` is today. Period math works from that, never from the browser's clock.
- **One migration for the milestone**, in task 1, with `team` support already in it. The owner runs SQL by hand, so tasks 2 to 4 need none.
- **Always filter by owner or actor.** The admin's RLS policies return callers' leads in active statuses and everyone's calls, so `me` queries must filter by `owner_id` / `actor_id` themselves.
- **Each page section has its own `<Suspense>`** with a skeleton. Reads go in `features/dashboard/queries.ts`; `getDashboardDaily(scope)` is wrapped in React `cache()` because cards and graph both use it.

### File map
```
app/(app)/dashboard/page.tsx            rewritten in T1, extended by T2-T4
features/dashboard/queries.ts           T1, T3
features/dashboard/components/          stat-cards (T1), dashboard-refresh (T1), comparison-chart (T2),
                                        dashboard-lists, reminder-section, recent-activity, dashboard-panel (T3), scope-switch (T4)
lib/dashboard/period.ts + test          T1 (totals, comparison), T2 (chart points)
lib/dashboard/sections.ts + test        T3
lib/dashboard/view.ts + test            T2 (metric, period), T4 (scope)
hooks/use-refresh-on-return.ts          T1
supabase/migrations/20261212150000_dashboard.sql      T1
supabase/tests/m4_task1_dashboard_rls.sql             T1
supabase/tests/m4_seed.sql, m4_seed_cleanup.sql       T1
```

---

## Rules for every task (each session reads this first)

- Read [AGENTS.md](../AGENTS.md), PRD §4, §6 and §14, DB.md §2.5 ("Reminders"), §2.6, §4 and §6, Tech.md §2 and §3, and the Deviations of earlier tasks here. Next guides are under `node_modules/next/dist/docs/app/` (there is no `01-app` folder): `guides/preserving-ui-state.md`, `guides/streaming.md`, `guides/single-page-applications.md`.
- **Only your own task.** Don't start the next one.
- **Migrations:** load the `supabase` and `supabase-postgres-best-practices` skills. Write the file, then **ask the owner to run it in the SQL editor and wait** (don't try the MCP apply). Include the `supabase_migrations.schema_migrations` insert. Afterwards regenerate `lib/supabase/database.types.ts`, run the advisors, update DB.md and its Migration log.
- **No data deletes or inserts through MCP.** Read-only queries are fine. Seed and cleanup scripts are run by the owner.
- **UI:** shadcn components only, Base UI `render` prop, Remix icons, semantic tokens. Check `components/ui/` first. Panels, menus and dialogs close when the page is hidden (`hooks/use-transient-open.ts`).
- **Pure logic** goes in `lib/` with relative imports and Vitest tests.
- **Never commit, push or create branches.** The owner does that.
- **Done means:** `npm run lint`, `npx tsc --noEmit`, `npm run build` and `npm test` pass; checked in the browser in dark and light, desktop and 390 px; docs updated; status ticked here and in PRD §17. If `next dev` crashes, check against `next build` + `next start -p 3001`.

---

## Task 1: Database functions and stat cards

**Goal:** `/dashboard` shows the four cards with real numbers for the signed-in user.

**Migration `20261212150000_dashboard.sql`:** two functions, both `stable security definer`, `search_path = ''`, `execute` for `authenticated` only. Both require an active user; `p_scope` is `me` or `team` (else `22023`); `team` by a non-admin is refused (`42501`).
- `dashboard_daily(p_scope text default 'me') → table(day date, dials int, positives int, sales int)`
  - Days are the **viewer's** timezone. Dense rows (zeros included), from the 1st of last month to today, in order.
  - Dials: `status_changes` where `is_dial`. Positives: those with `to_status in ('demo_awaiting','pending_payment')`.
  - `sales` is always `0`, with a comment that M5 fills it from `sales.sold_at` and `seller_id`.
  - Filter `created_at` by instants (the local start day converted to `timestamptz`), not by a cast on the column, and use separate branches for me and team, so `status_changes_actor_dial_idx` and `status_changes_dial_idx` are used.
- `dashboard_callbacks(p_scope text default 'me') → table(today int, overdue int)`
  - `today`: `call_later` leads with `callback_at` inside today, **including times already passed**. `overdue`: `callback_at < now()`, any day. "Today" is in each **lead owner's** timezone (DB.md "Reminders"). Counts only, no lead data.

**RLS script `m4_task1_dashboard_rls.sql`**, in the format of [m3_task3_status_changes_rls.sql](../supabase/tests/m3_task3_status_changes_rls.sql) (fake users, never commits, PASS/FAIL lines). Cover: a caller sees only their own counts; `team` refused for a caller and for an inactive user; `anon` can't execute; the admin's `me` excludes callers; `team` includes a deactivated user; Demo sent isn't a dial; a deleted lead's calls still count; day borders in a far timezone; a callback earlier today counts in both numbers; first and last row are the right days. Since existing rows are in the table, compare `team` results before and after the inserts.

**Test data, run by the owner:** the database has no leads and no calls before 11 December, so comparisons, overdue items and due follow-ups can't be seen without it.
- `m4_seed.sql`: for the admin and one caller, a list "M4 test" with leads named `M4T …`: overdue callbacks (today and earlier, more than 5), callbacks later today, follow-ups due and overdue (one kept open by a No answer), plus calls spread over last month and this month. Times are relative to `now()`. It removes its own rows first, so it can be run again on another day.
- `m4_seed_cleanup.sql`: removes the `M4 test` lists and the `status_changes` rows whose company starts with `M4T `.

**`lib/dashboard/period.ts`** (pure): types `DailyRow`, `Metric = "dials" | "positives" | "sales"`, `Period = "month" | "week"`.
- `periodTotals(days, metric, period) → { current, previousSameDay }`. Weeks start on Monday. Same day = the same position in the period; if last month was shorter (31 March), compare with all of it.
- `comparisonText(totals, period)`: "12 more than by this day last month", "3 fewer than …", "The same as by this day last week".
- Tests: 1st of the month, 31 March vs February, leap year, January vs December, a week that spans two months, Monday, Sunday, all zeros.

**UI**
- `stat-cards.tsx` (server component, shadcn `Card`): **Dials this month**, **Positive answers**, **Sales this month**, each with its number and the comparison in small muted text; **Call later today** with "3 overdue" under it (nothing when 0). When today's count is above 0 the last card gets a light `destructive` tint. Wording carries the meaning too, not only colour.
- Grid: 2 × 2 on phones and tablets, 4 across from `xl`.
- `use-refresh-on-return.ts` + `dashboard-refresh.tsx`: `router.refresh()` when the page is shown again (`hooks/use-page-hidden.ts`) and when the browser tab becomes visible, at most once every 30 seconds for the tab.
- Replace `ComingSoon` in [page.tsx](../app/(app)/dashboard/page.tsx); keep the static `PageHeader` outside Suspense.

**Docs:** DB.md §6 (replace the two planned functions) and Migration log; Tech.md structure.

**Check:** card numbers match a read-only query; a caller account sees only its own; picking a status on the Leads page and going back to the dashboard updates the cards; tint and second line appear and disappear.

---

## Task 2: Comparison graph

**Goal:** a cumulative line graph under the cards, comparing this period with the last. No migration, no new query.

- Load the `dataviz` skill first. Add shadcn `chart` with the CLI (it brings `recharts`). Make sure `lucide-react` isn't added. If the generated file fails `tsc` or lint, make the smallest fix and note it in Tech.md §1, like `spinner.tsx`.
- **`period.ts`: `chartPoints(days, metric, period)`** → one point per day of the period (month: up to the longer month's length; week: 7), each with the day's label and
  - `current`: running total, `null` after today
  - `previous`: last period's running total up to the same day
  - `previousRest`: the remainder from that day on, sharing the joint day so the line has no gap; `null` past last period's final day
  - Tests for the same edge cases as task 1, plus the joint point and the line ends.
- **`lib/dashboard/view.ts`:** `parseMetric`, `parsePeriod` (unknown values → `dials`, `month`) and a helper that writes the query string without default values, keeping other parameters. Tests.
- **`comparison-chart.tsx`** (client; gets the daily rows as a prop):
  - Selectors: shadcn `Tabs`, Dials / Positive answers / Sales and Month / Week, wrapping on 390 px.
  - State is the URL: read with `useSearchParams`, write with `window.history.replaceState`, so nothing is fetched. Opening `/dashboard` from the sidebar gives the defaults.
  - Headline: "**84 dials**, 12 more than by this day last month" (`comparisonText`, singular and plural).
  - Three Recharts `Line`s: current (strong, thicker), previous (muted), `previousRest` (same muted colour, faded). `type="linear"` or `stepAfter`, no smoothing that would dip below a total. Whole numbers on the y-axis, starting at 0. X-axis: day numbers, or Mon to Sun.
  - Tooltip: the day, this period's total and last period's total, with `previous` and `previousRest` shown as one "Last month" value. A legend names both lines.
  - Colours from theme tokens only. `--chart-1` and `--chart-2` are too light on a white card; pick a token that passes contrast in both themes. If none does, add `--dashboard-current` / `--dashboard-previous` to `globals.css`.
  - A screen-reader summary of the headline, and `accessibilityLayer` on.

**Check:** all 6 metric and period combinations with the seed data; Sales is a flat line at 0; hover and keyboard tooltip; reload keeps the choice, the sidebar link resets it; no request in the Network tab on a switch; the graph updates after a status pick elsewhere.

---

## Task 3: Work lists, Recent activity and the lead panel

**Goal:** the user sees whom to call today, opens a lead and records the call without leaving the dashboard. No migration.

**Queries** (`features/dashboard/queries.ts`), all in parallel and filtered by `owner_id = user.id`, with `LEAD_ROW_SELECT` and `toLeadRow` from [features/leads/queries.ts](../features/leads/queries.ts):
- Overdue callbacks: `status = call_later`, `callback_at < now`, oldest first.
- Call later today: `callback_at` from now to the end of today in the user's timezone (`lib/time.ts`), by time.
- Follow-ups: `follow_up_at <= now`, oldest first (so overdue come first). Never filter these by `demo_sent`.
- Each is capped at 200 rows with an exact count. Two callback queries, so a long overdue list can't push today's out.
- Recent activity: the latest 6 `status_changes` with `is_dial` and `actor_id = user.id`, with the embedded lead. The lead is set to `null` before it leaves the server unless the user owns it.

**`lib/dashboard/sections.ts`** (pure, tested): `sectionOf(lead, now, timeZone)` → `overdue`, `today`, `follow_up` or `null`, built on `followUpState` in [lib/leads/reminder.ts](../lib/leads/reminder.ts); plus the function that builds the three ordered lists from the leads, the clock and the **held** items. Rules:
- A picked lead is *held* in its section and position until the Undo time ends, showing its new status. Then it goes where its data says: usually away, or to another section (Call later again, for later today).
- After Undo it is an ordinary item again.
- New server rows replace local ones, but a held lead, or the one open in the panel, stays even if the server no longer returns it.

**Client component `dashboard-lists.tsx`** owns the leads by id, the held items and the panel. Reuse:
- `useStatusPicker`, `StatusDialog`, `StatusMenu`, `LeadStatusContext`, `LeadDisplayContext` (`showList: true`), `LeadReminder`, `PhoneLink`, `LeadCalls`, `LeadDetails`, `useNow`, `serverNow()`.
- `useStatusPicker` gets an optional `onSaved` callback, run after a successful save and after a successful Undo; the dashboard uses it to call `router.refresh()` for the cards, graph and activity. Export `UNDO_TOAST_MS` for the hold time. [leads-view.tsx](../features/leads/components/leads-view.tsx) keeps working unchanged.
- Move `saveNotes` and `saveContact` out of `LeadsView` into `features/leads/components/use-lead-edits.ts`, used by both.
- `LeadDetails` gets a `stacked` option (one column) for the panel.
- When the clock moves a callback from Today to Overdue, or the day changes, refresh once so the cards agree with the lists.

**Sections** (`reminder-section.tsx`): a `Card` with title and count, 5 items, and "Show all (12)" when there are more. An item: company, phone (`tel:` on mobile), callback time or follow-up state, `StatusMenu`. Clicking the item, but not its controls (`isInteractiveTarget`), opens the lead; the company is a real button for keyboard users. Overdue has the red "Overdue" badge and is hidden when empty; the other two show one short empty line.

**Recent activity** (`recent-activity.tsx`): 6 rows, no scrolling: company, `StatusBadge`, `relativeTime`. Plain text when the lead is gone. Takes an optional username per row, for task 4.

**One panel** (`dashboard-panel.tsx`): a single `Sheet`, right on desktop (about `sm:max-w-lg`), bottom below `md`. It shows either a section's full list or one lead. Opening a lead from the full list swaps the content and shows **Back**, so two sheets never stack. The lead view has company, type, list link, phone, open state, website badges, Google link, `StatusMenu`, reminder, calls and `LeadDetails`. If a list was capped, it says "Showing the first 200".
- The status pop-up opens over this panel. Check focus, Escape and outside clicks: only the pop-up may close. If Base UI treats them as unrelated dialogs, render `StatusDialog` inside the `SheetContent` while the panel is open, so it is a nested dialog.
- `LeadNotes` is keyed by lead, so switching or closing saves the note.

**Layout:** overdue, today, follow-ups, activity, in that order; one column on phones, two from `lg`, and three across from `xl` when Overdue is hidden.

**Check:** with the seed data as the admin and as a caller. No answer on an overdue callback: the item stays 10 s with the new badge, then leaves; the cards, graph and activity update. Undo within 10 s, and Undo after it left the list. Call later again for later today. Demo sent as the admin. A status picked from the panel and from Show all. A lead deleted elsewhere. Notes typed and the panel closed at once. An item turning overdue without a reload. The Leads page still works: pick, Undo, notes.

---

## Task 4: Admin Me / Team switch and milestone check

**Goal:** the admin can see the team's totals. No migration: task 1's functions already accept `team`.

- `lib/dashboard/view.ts`: `parseScope(params, isAdmin)`. `?scope=team` from a caller is read as `me`; the database refuses it too.
- `scope-switch.tsx`: `Tabs` **Me / Team** above the cards, rendered only for the admin, inside Suspense. It uses `router.replace` in a transition, keeps `metric` and `period`, shows the click at once (`useOptimistic`) and dims the numbers while loading, as `LeadsView` does.
- The page passes the scope to `getDashboardDaily`, `getDashboardCallbacks` and Recent activity.
- **Team activity:** the latest 6 calls by anyone, with the username from the embedded `profiles` (`status_changes_actor_id_fkey`). Only the admin's own leads can be opened; callers' lead data is never sent to the browser.
- **Callbacks and follow-ups** don't change with the switch. In Team mode their titles carry a muted "Yours" label.
- The refresh after a pick keeps the chosen scope.

**Milestone check:**
1. As a caller: no switch; `?scope=team` shows their own numbers; nothing of other users' in the page's data.
2. As the admin: Team = the sum of all users, checked with a read-only query; Me excludes callers.
3. The whole flow from task 3 in both modes, dark and light, desktop and 390 px, keyboard only once.
4. A new user with no leads and no calls: zeros, short empty texts, nothing broken.
5. Run the advisors and all four checks (lint, types, build, tests).

**Hand over to the owner:** run `m4_seed_cleanup.sql`, then a short script, written in this file, that first lists and then deletes the old test rows (16 rows in `status_changes` from 11–12 December, 4 `imports` without a list). It must match those rows only, since real calls may exist by then.

**Docs:** tick M4 in PRD §17, and check that PRD §6, DB.md and Tech.md describe what was built.

---

## Verification (whole milestone)

- `npm run lint`, `npx tsc --noEmit`, `npm test`, `npm run build`.
- The owner runs `m4_task1_dashboard_rls.sql`: every line PASS.
- The browser walk-through in task 4, with the seed data, as the admin and as a caller.
