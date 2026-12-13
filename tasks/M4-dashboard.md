# M4: Dashboard — implementation plan

## Status

Run in order, 1 → 4, one agent session each. Each task builds on the one before it.

- [x] **Task 1:** Database functions, stat cards, refresh rules, test data script
- [x] **Task 2:** Comparison graph (metric and period selectors, cumulative, faded remainder)
- [x] **Task 3:** Overdue callbacks, Call later today, Follow-ups, Recent activity, lead side panel
- [x] **Task 4:** Admin Me / Team switch; milestone check

### Deviations from the plan
_(each task adds its own here)_

**Task 1**
- **The migration inserts its own history row**, so there is one file to run.
- **`dashboard_callbacks` is one query for both scopes**, not two: it starts from `profiles` and uses `leads (owner_id, callback_at)` per owner. `dashboard_daily` has the two separate branches.
- **The refresh limit of 30 seconds applies to the browser tab only.** Coming back from another page of the app always reloads, because the user may just have recorded a call there.
- **The seed gives the two users different totals on purpose:** the admin makes more calls this month than last, the caller fewer. The caller is `test.invite`, set at the top of the file.
- **SQL tested on a local PGlite copy** of all 11 migrations, at ten moments: just before and after midnight, 31 March, 1 January, 29 February, 1 May and both daylight-saving Sundays. All 33 checks passed each time, also with the seed data in place. With 150,000 log rows each scope takes about 10 ms.
- **Migration and RLS script run by the owner (2026-12-13).** All 33 checks PASS on the real database, read from the Postgres log. The generated types match the file. Advisors: lint 0029 for the two functions (intended), nothing else new.
- **The tinted card uses the normal text colour** for its title and second line. Muted text on the tint has a contrast of only 3.84:1 in the light theme.
- **Browser check** (production build on port 3001, Chrome, as the admin, with the seed data):
  - The four cards match a read-only query: 97 dials (52 by the same day last month), 29 positive answers (15), 0 sales, 8 callbacks today, 7 overdue. Before the seed, with no callbacks, the card had no tint and no second line.
  - No answer on an overdue callback on the Leads page, then Dashboard: 98 dials, 7 today, 6 overdue. Undo pressed on the dashboard put all three back.
  - Coming back from Leads reloads the data, also with the browser's Back button. A return to the browser tab (simulated event) reloads it once, then not again for 30 seconds.
  - Dark and light, desktop and 390 px, no sideways scrolling, no console errors.
  - **Not checked in the browser:** a caller account. The numbers were checked in the database as `test.invite` instead (59 dials, 17 positive, 8 today, 7 overdue: only their own), and the RLS script covers the refusals. Task 4's milestone check includes a caller login.
- **Test data left in the database on purpose**, for tasks 2 to 4: the lists "M4 test" of the admin and `test.invite`. Run `m4_seed.sql` again on the day of each task, since its times are relative to now.

**Task 2**
- **Added at the owner's request (2026-12-13):** the dashboard content is in a centred container, `max-w-6xl` (1152 px), in `dashboard/page.tsx`. Tasks 3 and 4 put their sections inside it. From `xl` a three-column row gets about 370 px per column at most.
- **This period's line has one colour per theme:** `--chart-5` in light (7.05:1 on the card) and `--chart-2` in dark (8.88:1), through `theme` in the chart config, so `globals.css` has no new tokens. `--chart-3` and `--chart-4` pass 3:1 in both themes, but `--chart-4` is too close to the grey line in light.
- **A dot marks today** on this period's line. On the 1st and on Mondays the line is only that point.
- **On the last day of the previous period** (31 March, Sundays) `previousRest` is null everywhere, since nothing is left to fade.
- **`period.ts` also has `countText`** ("1 dial", "84 dials") for the headline. The helper that writes the query string is `dashboardSearch` in `view.ts`; task 4 adds `scope` to it.
- **No line animation**, so a switch or a refresh shows the new numbers at once.
- **Browser check** (production build on port 3001, Chrome, as the admin, with the seed data):
  - Dials and positive answers for both periods match a read-only query (month 97 vs 52 dials, week 67 vs 35). Sales is flat at 0.
  - Switching makes no request. A direct link keeps the choice, and so does the Back button; the sidebar link resets it.
  - Tooltip with the mouse and with the arrow keys; after today it shows only the last period.
  - No answer on the Leads page: 68 dials in the graph. Undo on the dashboard: 67 again.
  - Dark and light, desktop and 390 px, no sideways scrolling, no console errors on a clean load.
  - **Not checked in the browser:** a caller account (Task 4's milestone check includes it). The graph uses the same query as the cards.

**Task 3**
- **`sectionOf` is built on `leadReminder`**, not directly on `followUpState` (which `leadReminder` uses), so a list and the label under the badge can't disagree. A callback turns overdue one minute after its time (14:31 for 14:30), as in the lead table; the card follows with the refresh at that moment.
- **A held lead keeps its place through the time it had**, not an index, so it stays put while other items come and go.
- **The status pop-up is nested in the panel**, as the plan's fallback describes. Escape closes only the pop-up. Base UI gives a nested dialog no backdrop, so the panel stayed bright and its close button could be clicked under the pop-up. `dashboard-lists.tsx` adds a scrim over both; a click on it closes only the pop-up.
- **Notes and contact fields now follow a change made in the status pop-up** (`lead-notes.tsx`, `lead-contact-details.tsx`), unless something unsaved is typed there. Before, the open details kept the old note, and typing in it would have overwritten the new one. This also fixes the Leads page.
- **`queries.ts` filters the embedded lead** (`lead.owner_id`), so a lead that isn't the user's own never leaves the database. Task 4's team activity must keep that filter and drop only the one on `actor_id`. `ActivityCall.username` is ready for it.
- **In the panel, Back returns the focus to the lead it came from**, and the list keeps its scroll position.
- **`lib/leads/reminder.ts` also has `callbackTime`** ("Today 14:30", "12 Dec, 14:30"), and `lead-fields.tsx` has `ResponsivePhone` (a dialer link below `md`, plain text above).
- **Known and left alone:** if the Undo toast was hovered and the same lead is called again while it is still open, the new toast closes after the old one's remaining time instead of 10 seconds. Sonner doesn't restart the timer of a toast with the same id. This has been so since M3.
- **Browser check** (production build on port 3001, Chrome, as the admin, with the seed data from earlier the same night):
  - 8 overdue, 5 later today and 6 follow-ups match a read-only query.
  - No answer on an overdue callback: new badge at once, then cards, graph and activity within a second; the item left after 10 s. Undo within 10 s and after it had left the list both restored everything.
  - Call later again for later today: held under Overdue, then moved to Call later today. Demo sent: held with its new follow-up date, then left; it isn't in Recent activity.
  - Picks from the panel and from Show all, also with the keyboard. Undo with the panel open. A note typed and the panel closed at once was saved.
  - A callback turned overdue without a reload, and the card went from 5 to 6 overdue.
  - Leads page: pick with a pop-up, Undo and notes still work. The panel is closed after leaving the page and coming back.
  - Dark and light, desktop and 390 px (in a frame), no sideways scrolling, no console errors from the app. The three-column layout was checked by hiding Overdue by hand.
  - **Not checked in the browser:** a caller account (Task 4's milestone check includes it), and a lead deleted elsewhere while it is open (nothing was deleted; the merge rules are unit-tested). The cap of 200 was not reached either.
- **Test data was changed by this check** (extra calls, two test notes). Run `m4_seed.sql` again before task 4.

**Task 4**
- **The switch is in the page header's action slot**, on the right of the title (under it on phones). It is still above the cards, and it loads without pushing them down.
- **A second file, `dashboard-view.tsx`**, holds the state that the switch, the graph and the dimming share. `history.replaceState` (metric and period) cancels a navigation that is still loading, so Week clicked right after Team put the switch back to Me. Such a click now joins the navigation, and neither is lost.
- **`parseScope` takes the value, not all params**, like `parseMetric`. `DashboardScope` moved to `lib/dashboard/view.ts`.
- **What dims while loading:** the cards, the graph and Recent activity. The three work lists don't change with the switch, so they stay usable.
- **"Yours" is also in the Show all panel.** The page description lost its "Your", which was wrong in Team mode.
- **Browser check** (production build on port 3001, Chrome, with fresh seed data):
  - **Admin:** Team matches a read-only query over all users: 156 dials (96 by the same day last month), 46 positive answers (27), 0 sales, 16 callbacks today, 16 overdue, and 109 dials this week (57). Me shows only the admin's own (97, 29, 8, 7).
  - A pick in Team mode, also with the keyboard: cards, graph and activity update and the scope stays. Switching while the call is being saved or while the page reloads works, and a held lead keeps its place. Undo restores the numbers.
  - Reload, the Back button and a direct link keep the scope; the sidebar link resets it.
  - Callers' leads: with the activity limit raised to 60 for one test build, 23 calls by the caller were listed, 3 of them on leads the admin can read through RLS. None could be opened, and no caller's lead id was in the page.
  - **Caller (`test.invite`):** no switch, also with `?scope=team`; their own numbers only (59, 17, 8, 8); no lead id or name of the admin in the page; no Demo sent in the menu; No answer and Undo work.
  - Dark and light, desktop and 390 px (in a frame), no sideways scrolling, no console errors.
  - Once, around 10:53 UTC, the new numbers took over 4 seconds. Supabase's log shows every request was slow in that minute, also the smallest; it didn't happen again.
  - **Not checked in the browser:** a user with no leads and no calls (the owner doesn't have the login of `test2`). After the clean-up below, the owner's own dashboard shows this state.
- **Advisors:** nothing new.

### Clean-up for the owner (SQL editor)

1. Run `supabase/tests/m4_seed_cleanup.sql`. The three numbers it shows should be 0.
2. The old test rows from 11 and 12 December: 16 calls and 4 imports without a list. First look at them:

```sql
select 'call' as kind, s.id::text, s.company as name, p.username, s.to_status::text as status, s.created_at
from public.status_changes s
join public.profiles p on p.id = s.actor_id
where s.id in (2, 4, 5, 6, 7, 8, 49, 50, 52, 53, 54, 55, 56, 57, 58, 59)
  and s.lead_id is null and s.created_at < '2026-12-12 02:00+00'
union all
select 'import', i.id::text, i.file_name, p.username, null, i.created_at
from public.imports i
join public.profiles p on p.id = i.owner_id
where i.id in (
    'ae6c76b2-6979-41d2-b97a-c0bd778b31f4', '984686a9-1205-4bff-8392-3ba51c7b8715',
    '6d0c1082-2206-47ca-8fff-b03e7239faab', '2d6eb0ca-cbed-46d4-94e8-3a68f2cf8a04')
  and i.list_id is null and i.created_at < '2026-12-12 02:00+00'
order by kind, created_at;
```

3. If those are the 20 rows, delete them. This can't be undone. It names each row by id, so real calls can't match, and it stops without deleting anything if it doesn't find exactly 16 and 4:

```sql
do $$
declare
  v_calls integer;
  v_imports integer;
begin
  delete from public.status_changes
  where id in (2, 4, 5, 6, 7, 8, 49, 50, 52, 53, 54, 55, 56, 57, 58, 59)
    and lead_id is null and created_at < '2026-12-12 02:00+00';
  get diagnostics v_calls = row_count;

  delete from public.imports
  where id in (
      'ae6c76b2-6979-41d2-b97a-c0bd778b31f4', '984686a9-1205-4bff-8392-3ba51c7b8715',
      '6d0c1082-2206-47ca-8fff-b03e7239faab', '2d6eb0ca-cbed-46d4-94e8-3a68f2cf8a04')
    and list_id is null and created_at < '2026-12-12 02:00+00';
  get diagnostics v_imports = row_count;

  if v_calls <> 16 or v_imports <> 4 then
    raise exception 'Expected 16 calls and 4 imports, found % and %. Nothing was deleted.', v_calls, v_imports;
  end if;
end $$;
```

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
                                        dashboard-lists, reminder-section, recent-activity, dashboard-panel (T3), scope-switch, dashboard-view (T4)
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
