# CallScan: Architecture & Tech Stack

Last updated: 2026-12-13
Read with [PRD.md](PRD.md) (what to build) and [DB.md](DB.md) (data model). Update this file whenever the architecture, a dependency or a convention changes.

---

## 1. Stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Framework | **Next.js 16.5.1**, App Router | `cacheComponents: true`, `partialPrefetching: true` (see `next.config.ts`). **Read `node_modules/next/dist/docs/` before writing Next code**, because APIs differ from older versions. |
| UI runtime | React 19.3, TypeScript 5 (strict) | |
| Styling | Tailwind CSS 4.3 (via `@tailwindcss/turbopack`), `tw-animate-css` | Theme tokens live in `app/globals.css` |
| Components | **shadcn 4**, preset `b3STNutL7`: style `base-luma`, **Base UI** primitives (`@base-ui/react`), base colour `mist`, inverted menus with bold accent | Only shadcn components. See the UI rules in [AGENTS.md](../AGENTS.md). |
| Icons | `@remixicon/react` | The only icon set |
| Database / Auth | **Supabase**: Postgres 17, Auth, Realtime, `pg_cron`, `pg_net`, Vault | Project linked through the Supabase MCP (`.mcp.json`) |
| Supabase client | `@supabase/ssr` + `@supabase/supabase-js` | Cookie-based sessions |
| AI | Claude API via `@anthropic-ai/sdk`, model **`claude-opus-5-5`** (fallback option `claude-sonnet-5-5`) | Web audit only |
| Site metrics | Google **PageSpeed Insights API v5** | Free with an API key: Lighthouse scores and a mobile screenshot |
| Ranking check | A SERP API, default **Serper.dev** (to be confirmed in M9) | Optional, paid per search |
| Email | **Resend** | Morning summary, plus SMTP for Supabase Auth emails |
| Hosting | **Vercel** (Node.js runtime, Fluid compute) | |

### Dependencies to add (when the milestone that needs them starts)

| Package | Used for | Milestone |
| --- | --- | --- |
| `next-themes` | Dark (default) / light theme (no System option in the UI) | M0 ✅ |
| `framer-motion` | Sun/moon animation of the header theme switch (`components/animated-theme-toggle.tsx`) | UI polish after M7 ✅ |
| `server-only` | Guard server modules (admin client, AI, email) | M0 ✅ |
| `zod` (v4) | Validating Server Action input, CSV rows and AI output | M0 ✅ |
| `react-hook-form`, `@hookform/resolvers` | Forms, with the shadcn **Field** components | M0 ✅ (pulled forward for the login form) |
| `papaparse` (+ `@types/papaparse`) | CSV parsing in the browser for the import preview (`lib/csv/read.ts`). The delimiter is picked from the header line, not by Papa's guess (see below). | M2 ✅ |
| `libphonenumber-js` | Normalizing phones to E.164 for duplicate checks (`lib/phone.ts`, the `/min` metadata) | M2 ✅ |
| `@tanstack/react-table` | Lead table (shadcn Table + TanStack). **v9**: `useTable` + `tableFeatures`, not the v8 `useReactTable` most examples show. Filtering, sorting and paging stay on the server. | M3 ✅ |
| `date-fns`, `@date-fns/tz` | Day and clock-time math in a user's timezone (`lib/time.ts`: `TZDate`, `startOfDay`, `addDays`). Display formatting stays with `Intl` (`lib/format-date.ts`). `react-day-picker` v10 (the shadcn `calendar`) also uses them. | M3 ✅ |
| `recharts` (3.8) | Installed by the shadcn `chart` component. Used for the dashboard's comparison graph. | M4 ✅ |
| `sonner` | Installed by the shadcn `sonner` component (toasts, later the Undo toast) | M1 ✅ (pulled forward from M3) |
| `resend` (6) | Morning email (`lib/email/resend.ts`) | M7 ✅ |
| `@anthropic-ai/sdk` | Web audit AI | M8 |
| `cheerio` | Parsing fetched HTML in the audit worker | M8 |
| `vitest` (dev) | Unit tests for pure logic (`npm test` = `vitest run`; tests sit next to the code as `lib/*.test.ts`) | M1 ✅ (pulled forward from M2) |
| `@types/node` (dev) | Bumped `^20` → `^24` in M1: vitest 5 needs ≥ 22, and Vercel runs Node 24 | M1 ✅ |

The installed `cn` package (`lib/utils.ts` re-exports `cn` from it) was added by the shadcn preset. Keep using `@/lib/utils`.

shadcn components installed in M0: avatar, badge, button, card, collapsible, dropdown-menu, empty, field, input, label, popover, separator, sheet, sidebar, skeleton, tooltip. Added in M1: sonner, table, alert-dialog, switch, radio-group, select, combobox, input-group (+ textarea, its dependency), spinner. Added in M2: dialog, pagination, checkbox (task 1), tabs (task 3). Added in M3: alert (task 2), calendar (task 3; it type-checks with react-day-picker v10 as generated). Added in M4: chart (task 2; unchanged, no lucide). Its class for the axis text colour doesn't match Recharts 3.8's markup, so give each axis `tick={{ fill: "var(--muted-foreground)" }}`.

**Hand-edited `components/ui` file:** `spinner.tsx` (M1). The generated component types its props as `React.ComponentProps<"svg">`, which doesn't fit the Remix icon's props (`children` clash) and fails `tsc`. The only change is the prop type: `React.ComponentProps<typeof RiLoaderLine>`. Re-adding it with the CLI brings the error back. `hooks/use-mobile.ts` (generated with the sidebar) was rewritten with `useSyncExternalStore`, same API, because the generated version fails the `react-hooks/set-state-in-effect` lint rule. Re-adding the sidebar with the CLI would bring that back.

---

## 2. Project structure

```
app/
  layout.tsx                 # html/body, fonts, ThemeProvider, Toaster (sonner)
  globals.css                # Tailwind + shadcn tokens + status/badge colour tokens
  page.tsx                   # redirects to /dashboard
  icon.svg                   # favicon (phone-search mark)
  (auth)/                    # card pages, minimal layout
    login/  forgot-password/ # public (signed-in users are sent to /dashboard)
    reset-password/  onboarding/   # need a session (from an email link); onboarding = invite landing
    auth/confirm/            # email links land here: a Continue button; only its POST (confirmEmailLink) uses the token (M7)
  auth/
    signout/route.ts         # clears a session whose account was deleted or deactivated (?reason=deactivated → the login page says so)
  (app)/                     # signed-in shell: sidebar + header (bell, user menu)
    layout.tsx               # also mounts <FlashToast> (?toast= messages after redirects)
    dashboard/
    lists/  lists/[listId]/  lists/import/   # import wizard (?list=<id> preselects a list)
    lists/export/route.ts    # GET ?ids=<id>[,…] → CSV download (RLS client; 404 when none are the user's)
    audits/                  # Web Audit page
    payments/
    settings/
    admin/                   # admin-only (checked in layout + RLS)
      users/  users/[userId]/  queue/  sales/  invites/  follow-ups/
    dev/tokens/              # dev-only badge colour preview (404 in production)
  api/
    audits/worker/route.ts   # background audit step runner (secret-protected)
    cron/morning-email/route.ts   # POST, secret-protected: sends the morning summary (called by pg_cron)
components/
  ui/                        # shadcn-generated — do not hand-edit
  app-shell/                 # sidebar (nav-main, nav-admin, nav-items, use-waiting-count for Queue's number), header, theme toggle, bell, user menu
  theme-provider.tsx  brand.tsx  page-header.tsx  coming-soon.tsx
  password-input.tsx         # Input group with show/hide toggle
  flash-toast.tsx            # ?toast=<key> → Sonner toast, then removes the param
  status-badge.tsx  website-badge.tsx   # badges on the --status-* / --site-* tokens
  lead-website-badges.tsx  no-data.tsx  # a lead's website badges (kind + Booking, linked); muted "No data"
  date-picker.tsx            # a button with a calendar for a plain day (`2026-12-14`), with the first and last day that can be picked
  page-links.tsx             # "51–100 of 143" and the page links, for any paged list
  figure-card.tsx  money-card.tsx   # one figure with its name, for the totals at the top of a page; MoneyCard is the same for a sum of money
  month-select.tsx           # the month Select of the Sales and Users pages (`allTime` adds "All time")
  panel-scrim.tsx            # dims a side panel under a pop-up opened from it
  responsive-dialog.tsx      # pop-up: a Dialog from `md` up, a bottom Sheet on phones (use DialogFooter for its buttons)
  ...                        # other shared composed components
hooks/
  use-mobile.ts              # used by the shadcn sidebar
  use-now.ts                 # useNow(serverNow): the time to the minute, ticking; the server's value is used for hydration
  use-page-hidden.ts         # usePageHidden(): whether Next has hidden the page, and a callback when the user comes back
  use-refresh-on-return.ts   # useRefreshOnReturn(): reloads the page's data on return from another page, or from another browser tab (at most every 30 s)
  use-transient-open.ts      # useTransientOpen / useTransientState: dialog and menu state that resets when Next hides the page
features/
  <module>/                  # auth, invites, settings, lists, leads, import, dashboard, sales, admin, transfers, notifications, audits, payments
    actions.ts               # 'use server' Server Actions (zod-validated)
    queries.ts               # server-only reads (RLS client)
    schemas.ts               # zod schemas shared by forms + actions
    components/              # module UI (client/server components)
lib/
  auth.ts                    # DAL: getSessionUser(), getCurrentUser() (+ onboarding gate), requireAdmin(), displayName()
  action-result.ts           # ActionResult<T> = { ok: true, data } | { ok: false, error, field? }
  app-url.ts                 # appUrl(), authConfirmUrl() (server-only)
  auth-errors.ts             # Supabase Auth error code → plain message, and the deactivated-account message (tested)
  email-link.ts              # /auth/confirm: link types, fixed destination and title per type, link_invalid path (tested, M7)
  safe-next-path.ts  username.ts  timezones.ts  relative-time.ts   # pure, tested
  money.ts  money-input.ts  months.ts   # pure, tested: formatMoney(); an amount as typed ↔ a number (M5); months `2026-12` for pages with a month filter (M5)
  status.ts                  # lead status / website kind labels, admin-only and positive-answer sets
  supabase/
    env.ts                   # NEXT_PUBLIC_* Supabase URL + publishable key
    server.ts                # createServerClient (cookies) — RLS as the user
    client.ts                # createBrowserClient — RLS as the user
    admin.ts                 # service-role client — 'server-only', used sparingly
    stateless.ts             # publishable-key client without cookies (password check, reset emails)
    proxy.ts                 # updateSession(): cookie refresh + auth redirects, used by /proxy.ts
    database.types.ts        # generated — never hand-edit
  csv/                       # pure, tested (M2):
    columns.ts               #   TEMPLATE_COLUMNS, EXPORT_EXTRA_COLUMNS, REQUIRED_COLUMNS, RawRow
    read.ts                  #   readCsvFile(): 5 MB / 2,000-row limits, UTF-8 → Windows-1250 decode, parse
    map-row.ts               #   mapRow(): raw row → LeadDraft + skip reason (no_name / no_phone / closed)
    dedupe.ts                #   findInFileDuplicates(): by place_id, then phone_normalized
    import-plan.ts           #   the import plan shared by the preview and the server action: analyzeRows (auto skips), duplicateLookupKeys,
                             #   applyTeamMatches (find_duplicates results), resolveImport (ticks → drafts + skipped rows), labels
    write.ts  template.ts    #   toCsv() (; + BOM + decimal commas + formula guard), blankTemplateCsv()
    export.ts                #   lead → export row (status label, callback_at in the user's timezone), buildExportCsv (+ `list` column for
                             #   several lists), export file name + Content-Disposition (RFC 5987 UTF-8 name with an ASCII fallback)
    numbers.ts               #   decimal-comma parse/format
  website/                   # hosts.ts (extendable lists), normalize.ts (cleanUrl, normalizeDomain), classify.ts (pure, tested)
  admin/                     # pure, tested (M5): queue.ts (the queue's tabs, limit and order, and saved changes laid over the server's rows),
                             #   follow-up-groups.ts (the team's open follow-ups by owner, with each owner's own calendar),
                             #   users.ts (the Users pages' month and page in the URL, without the defaults; Lost reasons as labelled rows; the open deals of the Deactivate pop-up; the audit limit as typed)
  leads/                     # pure, tested (M3): contact-link.ts (demo contact → mailto / WhatsApp / profile link), view.ts (lead table URL state, paging with `shift`), rows.ts (merging server rows with rows changed in the view),
                             #   form.ts (Add/Edit lead form ↔ columns on top of mapRow, contact-field cleaning), status-details.ts (which status fields the expanded view shows),
                             #   status-pick.ts (a status pick → `set_lead_status` details, demo-contact defaults, price and demo-link parsing, the optimistic row patch of a quick pick),
                             #   reminder.ts (the callback or follow-up line under the status badge: upcoming, due, overdue)
  notifications/             # pure, tested (M7): describe.ts (a notification's type and `data` → its two lines of text), target.ts (the page it opens, or null, and the demo link)
  sales/                     # pure, tested (M5): view.ts (the Sales page's month and page in the URL, without the defaults)
  payments/                  # pure, tested (M5): view.ts (the caller's Payments page: the page of each table in the URL), totals.ts (adding up commissions, in cents)
  paging.ts                  # parsePage() and pagesFor(): the page number from the URL and the number of pages
  dashboard/                 # pure, tested (M4): period.ts (this month or week so far and the same days of the previous one, from the rows of `dashboard_daily`, the
                             #   comparison text and the graph's points), view.ts (Me / Team and the graph's metric and period in the URL, without the defaults),
                             #   sections.ts (which work list a lead belongs to, the held leads, merging server leads with the user's own changes)
  format-date.ts             # formatDateTime / formatDay in a given IANA timezone, tested
  search.ts                  # searchPattern(): typed text → `ilike` pattern for leads.search_key, tested
  download.ts                # downloadCsv(): saves CSV text from the browser
  phone.ts                   # E.164 normalization (row country → HR fallback), tested
  hours.ts                   # parseWorkingHours(): Outscraper JSON / csv-compatible / own JSON → { mon: [["09:00","17:00"]], … }, tested; storedWorkingHours() reads the stored JSON back
  open-now.ts                # openState() / openLabel(): "Open", "Opens 9:00", "Closed" from the hours, in Europe/Zagreb for every lead, tested
  server-now.ts              # serverNow(): the request's time (server-only, `io()`), passed to `useNow`
  time.ts                    # user-timezone helpers, tested incl. both daylight-saving changes: start of day, add days, day + time ↔ UTC, the Call later quick picks and default time (M3)
  money.ts                   # formatMoney(): EUR in hr-HR, tested
  audit/                     # fetcher, pagespeed, serp, claude prompt + schema, pipeline steps
  email/                     # M7: morning-summary.ts (pure, tested: a row of `morning_email_recipients` → subject, HTML and text; its zod schema),
                             #   resend.ts (server-only: createEmailSender(), with an idempotency key; returns error codes only)
proxy.ts                     # session refresh + auth redirects (Next 16 "proxy", formerly middleware)
supabase/
  migrations/                # SQL migrations, timestamped, mirrored in DB.md "Migration log"
  tests/                     # RLS scripts (never commit, PASS/FAIL lines) and test data for the browser checks (`mN_seed.sql` with its cleanup), all run by the owner in the SQL editor
  templates/                 # Auth email templates + README with the one-time dashboard checklist
  setup/                     # SQL the owner runs once at go-live, with values that must not be in the repo (morning_email_cron.sql)
```

Conventions:
- **Server code by default.** Add `'use client'` only to interactive leaf components (dropdowns, forms, tables, charts).
- On a dynamic route (`/lists/[listId]`) the app shell is prerendered without a known pathname, so every client component that calls `usePathname()` (e.g. `NavMain`) must sit inside `<Suspense>`. Don't use `SidebarMenuSkeleton` in such a fallback: it calls `Math.random()` and fails the build.
- Modules that touch secrets (`lib/supabase/admin.ts`, `lib/audit/*`, `lib/email/resend.ts`) start with `import 'server-only'`.
- Pure logic (CSV mapping, classifier, phone, hours, period math) lives in `lib/` with no framework imports, and has Vitest tests.
  - Modules that the tests run import each other with **relative paths**, not `@/`. There's no `vitest.config`, so the `@/` alias doesn't resolve in tests (type-only `@/` imports are fine, since they're erased).
  - `lib/csv` is shared by the browser (import preview) and the server (the import action runs `mapRow` again), so it must stay free of `server-only` and Node APIs.
  - **CSV delimiter:** `read.ts` picks `,`, `;` or tab by counting them in the header line. Papa's `delimitersToGuess` needs an average of 2+ fields over the first rows, so it falls back to `,` for a 2-column `;` or tab file that ends with a newline.
  - **Test fixtures:** `lib/csv/samples.test.ts` reads `docs/samples/*.csv` (the Outscraper exports), so keep those files in the repo.

---

## 3. Rendering, data access and caching

- **Reads:** Server Components call `features/*/queries.ts`, which use the **RLS-scoped server client**. RLS is the security boundary. Queries never use the service role for user-facing reads.
- **Writes:** Server Actions in `features/*/actions.ts`:
  1. Validate input with zod.
  2. Call Supabase. **Anything multi-step or permission-sensitive goes through a Postgres function (RPC)** so it's atomic and enforced in the DB (see the [DB.md functions list](DB.md#6-functions-rpc)).
  3. Revalidate with `revalidatePath` / `updateTag` (read `node_modules/next/dist/docs/app/getting-started/revalidating.md` first).
  4. Return a typed result `{ ok: true, data } | { ok: false, error }`. Don't throw expected errors.
- **Cache Components rules (Next 16):**
  - Data is **dynamic by default**. Almost everything here is per-user, so **don't use `'use cache'` on user data**. Use `'use cache: private'` only if per-request dedupe is needed.
  - Components that read cookies (the Supabase session) must render inside a `<Suspense>` boundary, so the static shell (layout, nav skeleton) streams first. Each page provides skeleton fallbacks built from the shadcn `skeleton` component.
  - Don't export `runtime` from any route. Cache Components requires the Node.js runtime and rejects the `runtime` segment config.
  - Long route handlers export `maxDuration` (see the audit worker).
- **Lead rows live in client state** (`features/leads/components/leads-view.tsx`). Server rows are merged in, and a row changed in this view keeps its place even if it no longer matches the filter (`lib/leads/rows.ts`). Status picks (M3 task 3) patch the row from the Server Action's result without `refresh()`, then show a Sonner toast with **Undo** (10 s) that calls `undo_status_change`.
- **One lead can be on two pages** (its list, and `/lists?q=…`), and Next keeps both mounted. A lead view reloads its rows when the user comes back to it, and a status saved or undone from a hidden view refreshes the page on screen (`hooks/use-page-hidden.ts`).
- **The current time is never read during render.** Pages pass `serverNow()` to `LeadsView`, and rows read the ticking time from `LeadDisplayContext` (with the timezone, and whether to name each lead's list).
- **The database decides what "today" is on the dashboard.** `dashboard_daily` returns one row per day up to today in the user's timezone, and `lib/dashboard/period.ts` works out the totals and comparisons from those rows, never from the clock. The cards and the graph share one request through `getDashboardDaily` (React `cache()`).
- **The dashboard's money comes from one function** (`dashboard_earnings`, shown by `earnings-summary.tsx`). It returns null for what a role doesn't have, so a sale amount never leaves the database for a caller.
- **No live updates on the dashboard.** `router.refresh()` runs when the user comes back to the page or to the browser tab (`hooks/use-refresh-on-return.ts`), after every saved pick and Undo, and when the clock makes a callback overdue or starts a new day.
- **The dashboard's choices go through one provider** (`features/dashboard/components/dashboard-view.tsx`). The graph's metric and period only change the URL (`history.replaceState`); Me / Team is a `router.replace` that loads new numbers. `replaceState` cancels a navigation that is still loading, so a metric or period picked during that time joins the navigation instead.
- **Me / Team is decided on the server** (`parseScope`): `?scope=team` from a caller is read as `me`, and the database functions refuse it too. In Team mode only numbers and the calls' company, status, time and username reach the browser; `getRecentActivity` drops every lead that isn't the admin's own.
- **The dashboard's leads also live in client state** (`features/dashboard/components/dashboard-lists.tsx`, rules in `lib/dashboard/sections.ts`). A lead that was just called is *held* in its list until the Undo time ends. The server's copy wins on a refresh, except for a lead that is still being saved; a held lead, or the one open in the panel, stays even if the server no longer returns it.
- **A dialog over a panel** is rendered inside the panel's `SheetContent`, so Base UI treats it as nested and Escape closes only the dialog. Nested dialogs get no backdrop, so the panel adds its own scrim (`components/panel-scrim.tsx`).
- **Money is written only by the sales functions** (DB.md §6), called from `features/sales/actions.ts`. The form and the action check the same zod schema (`saleFormSchema`, amounts as text), the database checks everything again, and its `22023` messages are shown on the field they name. Totals come from SQL (`sales_totals`), never from adding up the rows of a page.
- **Payments are part of the sale.** `listSales` loads the payments of its page of sales, so the side panel has them at once and `refresh()` updates everything together. `payments-section.tsx` (paid, owed, record, edit, delete) must sit inside a side panel, because it renders its own pop-ups and scrim there.
- **The Users pages take every figure from `admin_user_stats`** (`listUserStats`, `getUserStats` in `features/admin/queries.ts`), never from adding up rows. On a user's page only the results follow the month; the sales list is `listSales({ month: ALL_TIME }, sellerId)`. `SalesList` (`features/sales/components/sales-list.tsx`) is the table with its side panel, shared with the Sales page; its `showSeller={false}` hides the Caller column.
- **A user's audit settings show the page's data** (`features/admin/components/audit-settings.tsx`): `useOptimistic` over the server's values, and the action calls `refresh()`, so a failed save falls back by itself. The controls stay enabled while saving, because a click on the switch right after typing a number first saves the number (blur), and a disabled switch would lose the click.
- **Pay all owed sends the total it shows.** `pay-all-owed.tsx` adds up the sales it lists in whole cents and passes the sum as `p_expected_total`. If something changed since, the database refuses (`55000`), the action calls `refresh()`, and the open dialog shows the new sales and total with "The amount changed. Check it again."
- **A lead in a pending transfer is read-only everywhere** (M6). `LEAD_FIELDS_SELECT` embeds the transfer's receiver, flattened to `sending_to` (`withSendingTo` in `features/leads/queries.ts`), so every lead row can show `LeadSending` ("Sending to ana"). The database refuses the changes anyway. A whole list that is being sent is found through `transfers.source_list_id` (`listSendingLists`), not through its leads.
- **Sending goes through one dialog** (`features/transfers/components/send-leads-dialog.tsx`) for a list, a selection or one lead. It loads the receivers and `send_preview` each time it opens; its texts are built in `lib/transfers/summary.ts`.
- **Waiting transfers are answered on the Leads page** (`features/transfers/components/transfers-section.tsx`, M6). It is the first thing in every state of the page (lists, no lists, search) and stays mounted when it is empty, because it calls `useRefreshOnReturn`. `LeadsView` therefore doesn't refresh on return in its all-lists search, or the page would load twice. The receiver's card reads only the transfer's row (`status_counts`, `lead_count`), never the leads.
- **A transfer that ended meanwhile is a normal answer, not a crash.** On `55000` or `P0002` the action looks up what happened (`getTransferState`), returns a plain message ("ana cancelled this transfer.", `endedText`) and calls `refresh()`.
- **The caller's Payments page never touches `sales`** (`features/payments/queries.ts`): it reads `commission_balances` and `commission_payments`, filtered by `user_id`. `getCommissionTotals(userId)` works for any user when the admin calls it. There is no database function for these totals, and PostgREST aggregates are off in this project, so it reads **all** of the user's commissions and adds them up in whole cents (`lib/payments/totals.ts`).
- **Sidebar items that depend on the role** stream in through a gate in `app-sidebar.tsx`: the Admin group for the admin, and Payments for callers (as a child of `NavMain`, since that list is part of the static shell).
- **Sold is a status pick with its own form.** `useStatusPicker` opens it and patches the row like any other pick, but there is no Undo: Cancel sale on `/admin/sales` is the way back. `sold-dialog.tsx` takes a small `{ id, company, agreed_price, owner }` object, and `owner: null` means the admin's own lead, without commission.
- **Lead queries always filter by `owner_id`.** The admin's RLS policy also returns callers' leads in active statuses, so RLS alone would mix them into the admin's own lists, counts and exports.
- **Realtime:** the notification bell subscribes to Supabase Realtime `postgres_changes` on `notifications`, filtered by `user_id` (M7); audit progress will do the same on `audits`. RLS applies to Realtime.
- **The bell treats an event only as a sign that something changed** (`features/notifications/use-notifications.ts`). Every event, reconnect, `online` event and return to the tab leads to one debounced reload through RLS (`loadNotifications` in `select.ts`, used by the server and the browser). The payload is never shown: DELETE events can't be filtered and carry only an id, and missed events aren't sent again. Call `supabase.realtime.setAuth()` before subscribing, or RLS lets nothing through. A toast uses the notification's id, so Undo can take it back.
- **The bell never takes a page down.** `NotificationBellLoader` in `app-header.tsx` sits in its own `<Suspense>`, and `getNotifications` returns null on an error; the bell then loads again in the browser.
- **`/lists/<list>?lead=<lead>` opens one lead** (`leadHref` in `lib/leads/view.ts`). The page finds the lead's table page (`findLeadPage`), and `LeadsView` expands it, scrolls to it and drops the parameter. It must do that with `router.replace`: after `history.replaceState` the router still thinks it is on that link, and the next click on it loads nothing. With a search or filter in the URL, `lead` is ignored.
- **The admin queue lays saved changes over the server's rows** (`features/admin/components/queue-view.tsx`, rule in `lib/admin/queue.ts`). A saved change covers a lead only while the server's copy is still the old one (same `status_changed_at`), so a handled lead leaves its tab at once and the newer copy takes over after `router.refresh()`. That refresh also renders the sidebar's count again (`AdminNavGate`); `use-waiting-count.ts` counts once more with the browser client on a path change or when the tab is shown again (at most every 30 s).
- **Admin reads of callers' leads** (`features/admin/queries.ts`) select the lead fields without `lists`, which the admin can't read, and join the owner's username and timezone (`TeamLead`). `LeadInfo` (`features/admin/components/lead-info.tsx`) is the read-only view of such a lead. `useStatusPicker` and `StatusDialogs` work for both kinds of row; `callerOf` says whose lead it is, which hides the note field and adds the commission.
- **Pagination:** server-side with `range()`. Search, filters, sort and page are kept in URL search params (`lib/leads/view.ts`), so pages can be shared and the back button works. Page links are `next/link`, so the selection and toasts survive a page change. Links to later pages carry `shift`, the number of rows that left the filter while calling, so the next page doesn't skip leads.

---

## 4. Auth & accounts

- **Supabase Auth, email + password**, invite-only. The one-time dashboard setup (sign-up off, *Secure email change* off, minimum password 8, 24 h email links, redirect URLs, templates) is in [supabase/templates/README.md](../supabase/templates/README.md).
- **Email links (token-hash flow).** Every auth email (invite, reset, email change) links to `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=<type>`. The app always passes `redirectTo = APP_URL/auth/confirm` (`authConfirmUrl()`), so the same templates work on localhost and in production. The link carries no redirect target.
  - **Continue page (M7).** `/auth/confirm` is a page (`app/(auth)/auth/confirm/page.tsx`), not a route handler, because mail scanners open links (and run their scripts) before the user does, which would use up a one-time token. Opening it changes nothing: it shows a title by type ("Join CallScan", "Reset your password", "Confirm your new email") and a **Continue** button. There's no automatic submit on purpose. A missing token or unknown type redirects to `link_invalid` at once (from inside `<Suspense>`, so as a client redirect with a meta-refresh fallback). The page is `noindex` and `referrer: no-referrer`, since its URL carries the token.
  - The button posts a plain `<form>` (works without JS) to the Server Action `confirmEmailLink` (`features/auth/actions.ts`): zod-checks the hidden `token_hash` and `type`, calls `verifyOtp({ type, token_hash })` (which sets the session cookies) and redirects by type (`lib/email-link.ts`): `invite` → `/onboarding`, `recovery` → `/reset-password`, `email_change` → `/settings`. `user_banned` → the deactivated message. Bad or used links go to `/login?error=link_invalid` (or `/dashboard?toast=link_invalid` if already signed in). Server Actions only accept same-origin POSTs, so a link can't be used up from another site either.
- **Invite** (`features/invites/actions.ts`, admin only; the action checks the role itself before using the service-role client):
  1. Reject if the email already has a pending invite.
  2. `auth.admin.inviteUserByEmail(email, { redirectTo })` creates the auth user (and its profile, via `handle_new_user`) and sends the email. A confirmed account fails with `email_exists` → "This email already has an account."
  3. Insert the `invites` row with the **user's** client (RLS enforces admin), `user_id` = the new user.
  4. Invitee opens the link → `/onboarding` → sets the password (`updateUser`) **then** the username (`profiles` update). In that order, so a failure never leaves someone past the onboarding gate without a password they know. The `on_profile_onboarded` trigger marks the invite accepted.
  - **Resend:** `inviteUserByEmail` again (Supabase re-sends while the user is unconfirmed) and bump `last_sent_at`. If the invitee already opened the link but didn't finish onboarding, Supabase refuses (`email_exists`), so a reset email is sent instead; `/reset-password` sends users without a username to `/onboarding`.
  - **Revoke:** `auth.admin.deleteUser(user_id)` only if the profile has no username (the cascade removes the profile), then `status = 'revoked'`.
- **Onboarding gate** (`lib/auth.ts`): `getSessionUser()` verifies the session (`getClaims`) and loads the profile; `getCurrentUser()` adds a redirect to `/onboarding` while `username` is null. Every app page (through the header's user menu) calls `getCurrentUser()`. Only `/onboarding` and `/reset-password` use `getSessionUser()`. If the token is still valid but the profile is gone (revoked invite) or inactive (deactivated, with `?reason=deactivated`), it redirects to `/auth/signout`, a route handler that clears the cookies; otherwise the proxy would bounce `/login` back to `/dashboard` in a loop.
- **Password reset:** `/forgot-password` → `resetPasswordForEmail(email, { redirectTo })` on the **stateless client** (no PKCE verifier cookie, so the link works in any browser). Always reports success; only rate limits are shown. `/reset-password` → `updateUser({ password })` → `signOut({ scope: 'others' })`.
- **Settings:** username (`profiles` update, unique violation `23505` → "That username is taken"); email change via `updateUser({ email }, { emailRedirectTo })`, confirmed by the new address only, the pending address is read from `getUser().new_email`; password change checks the current password with `signInWithPassword` on a throwaway stateless client (then ends that session), then `updateUser` + `signOut({ scope: 'others' })`. Preferences save on change; the timezone is validated against `Intl.supportedValuesOf('timeZone')` in the action and by the DB trigger.
- **Username live check:** a debounced (400 ms) RLS-scoped select on `profiles` from the browser client (`features/auth/use-username-check.ts`). The unique index stays the real guard.
- **Error messages** come from `lib/auth-errors.ts` (Supabase codes → plain text). Supabase's own messages are never shown, since some reveal whether an email has an account.
- **Log out** signs out this device only (`scope: 'local'`).
- **Profile row:** an `on_auth_user_created` trigger inserts into `profiles` (role `caller`, timezone `Europe/Zagreb`). Invites always create callers; the first admin is promoted once by SQL (DB.md §8).
- **`proxy.ts`:**
  - Refreshes the Supabase session cookie on every request (the standard `@supabase/ssr` pattern adapted to `proxy`).
  - Public paths: `/login`, `/forgot-password`, `/auth/*`. Signed-out visits elsewhere go to `/login?next=<path>`; signed-in visits to `/login` or `/forgot-password` go to `/dashboard`. `/onboarding` and `/reset-password` need a session but aren't bounced. `next` is only honoured for same-site relative paths (`lib/safe-next-path.ts`).
  - The matcher excludes static assets and `/api/*` routes that use secret auth.
  - It's only an optimistic check. Pages and actions still verify the user through `lib/auth.ts`, and admin pages check the role in their layout (`requireAdmin()`, 404 for non-admins).
- **Session reads and Cache Components:** `getSessionUser()`/`getCurrentUser()` read cookies, so they're only called inside `<Suspense>` boundaries (user menu, admin nav, admin layout, page sections). The `(app)` layout itself stays static, so every app route prerenders its shell (`◐` in the build output). They're deduped per request with React `cache()`, not `'use cache'`. **`createClient()` in `lib/supabase/server.ts` starts with `await io()`**: supabase-js reads the clock (token expiry) before every request, which Cache Components rejects while prerendering, including runtime prefetches where cookies are available (`partialPrefetching`). `io()` resolves immediately at request time, in actions and route handlers.
- **Server Action body limit:** `next.config.ts` sets `experimental.serverActions.bodySizeLimit: '4mb'` (default 1 MB). The import sends up to 2,000 parsed rows (template columns only) to `importLeads`; the sample's 61 rows are ~130 KB of CSV. Vercel caps a request at 4.5 MB, so don't raise it further: send less instead.
- **CSV export, template and merge (M2):** `/lists/export` is a GET route handler, so the Export buttons and menu items are plain `<a href>` links (not `<Link>`) and the browser downloads the `Content-Disposition: attachment` response without leaving the page. It reads leads in pages of 1,000 (PostgREST's row cap) and only from lists the user owns; the admin's wider `leads` read policy can't leak into an export. Route handlers don't run the `(app)` layout, so the handler calls `getCurrentUser()` itself. The blank template is built in the browser (`DownloadTemplateButton`, a Blob from `blankTemplateCsv()`). Merging calls the `merge_lists` RPC through the `mergeLists` action.
- **CSV import (M2):** the file is parsed in the browser (`lib/csv`); the preview's team-wide duplicate check calls the `checkDuplicates` action (`find_duplicates` RPC). `importLeads` maps every row again with `mapRow`, repeats the duplicate check and applies the user's ticks with `resolveImport` (`lib/csv/import-plan.ts`), then calls `import_leads` and `redirect()`s to `/lists/[id]?import=<id>`. Skipped rows are loaded on demand by `loadSkippedRows` when the sheet opens.
- **Dev logging:** `next.config.ts` sets `logging.serverFunctions: false`. By default `next dev` prints every Server Action call **with its arguments**, which would put passwords and invite emails in the terminal. Keep it off.
- **Deactivation** (`features/admin/actions.ts`, M5): `deactivateUser` calls the `deactivate_user` RPC (leads moved or deleted, `is_active = false`; pending transfers both ways cancelled, M6), then bans the auth user with the service-role client (`updateUserById(id, { ban_duration: '876000h' })`). If only the ban fails, the user is still kept out by `is_active`, and the page offers to try it again (`blockLogin`). `reactivateUser` lifts the ban (`'none'`) first, then calls `reactivate_user`.
  - **A deactivated user is told so** ("This account has been deactivated…", `ACCOUNT_DEACTIVATED`) in every way in: `signIn` for `user_banned`, and for a sign-in that works while the profile is inactive (it is signed out again); an open session at its next page load or action (`getSessionUser()` → `/auth/signout?reason=deactivated` → `/login?error=deactivated`); a session whose token has expired, which the ban stops from refreshing (`proxy.ts`); and an email link (Continue on `/auth/confirm`).
  - Until its access token expires (an hour at most), an open session can still call the Supabase API directly. RLS then shows it only its own rows, the leads are already gone, and every RPC that checks `is_active` refuses.
- **Auth emails** go through **Resend as custom SMTP** (M7): Supabase Auth → SMTP, `smtp.resend.com:465`, sender `CallScan <noreply@ivanzrno.me>`, with its own Resend key that only Supabase knows (not in `.env`). Click and open tracking are off for the domain, because click tracking rewrites the links. The project-wide limit starts at 30 emails an hour (Auth → Rate Limits). Steps: [supabase/templates/README.md](../supabase/templates/README.md) §4. Before that, Supabase's built-in mailer only delivered to members of the Supabase organization.

---

## 5. Background audit pipeline

Audits take 2–5 minutes, longer than one serverless request should run, so the job runs as **resumable steps**. Each step stays well under Vercel's function limit and stores its state in the `audits` row.

```
enqueue (Server Action)
  → checks daily limit + ranking permission (RPC enqueue_audit)
  → inserts audits row(s) status='queued'
  → after(() => fetch(APP_URL/api/audits/worker, { headers: { Authorization: Bearer CRON_SECRET } }))

/api/audits/worker  (maxDuration = 300)
  1. claim one job:  RPC claim_audit_job()  — UPDATE … WHERE status IN ('queued','running') AND locked_until < now()
                     … FOR UPDATE SKIP LOCKED, sets locked_until = now()+5 min, respects per-user parallel cap (2)
  2. run its next step, save results into audits.findings / step / progress
  3. if more steps remain → status stays 'running', kick worker again via after()
  4. on error → retry the step up to 2×, then status='failed' + error_reason (plain language)

safety net: pg_cron every minute → pg_net POST /api/audits/worker  (recovers stalled jobs, drains queue)
```

**Steps:**

| # | Step | What it does | Progress label |
| --- | --- | --- | --- |
| 1 | `fetch` | GET the URL (follow redirects, 20 s timeout, realistic UA, max ~2 MB). Records final URL, HTTPS yes/no, status. Parses with cheerio: title, meta description, h1/h2, visible text (trimmed to about 8k chars), phone/mailto/booking/contact CTAs and where they sit, social links, © year and other outdated signals, viewport meta. | Fetching site… |
| 2 | `pagespeed` | PageSpeed Insights, mobile strategy: performance score, LCP/CLS/TBT, SEO audits (title, meta, crawlable, tap targets, font sizes), the final screenshot (base64 JPEG). | Checking speed and mobile… |
| 3 | `ranking` (optional) | SERP query for the search phrase (`gl=hr`, `hl=hr` for Croatian leads). Finds the domain's position in the organic results and the local pack (top 20). | Checking Google ranking… |
| 4 | `analyze` | One Claude call (below) → 4 ratings + report + extra findings. | Writing report… |
| 5 | `finalize` | Saves the result, deletes the previous audit for the same `(owner_id, domain)`, links it to the owner's leads with a matching domain, and sends an "Audit finished" notification for background batches. | Done |

Failure reasons are written for the caller, e.g. "The site didn't respond", "The site blocks automated visits", "The address doesn't exist". A failed audit doesn't count against the daily limit (the limit counts audits that aren't failed and were created today in the user's timezone).

---

## 6. AI web audit (Claude)

- **SDK:** `@anthropic-ai/sdk` (TypeScript). The client is created in `lib/audit/claude.ts` (`server-only`) and reads `ANTHROPIC_API_KEY`.
- **Model:** `process.env.AUDIT_MODEL ?? 'claude-opus-5-5'`. Switch to `claude-sonnet-5-5` by changing the env var only. Prices per million tokens (input/output): Opus 5.5 $4 / $20, Sonnet 5.5 $2 / $10.
- **Request shape:**
  - `thinking: { type: 'adaptive' }` (thinking can't be disabled on Opus 5.5). Set `output_config.effort` explicitly. Start at `'medium'` (the Opus 5.5 default) and try `'low'` for cost.
  - **Structured output** with `client.messages.parse()` and a zod schema (`output_config.format`), so the response is validated:
    ```ts
    { design: 'good'|'average'|'bad', seo: …, speed: …, cta: …,
      report: string /* 300–600 chars, user language */,
      opener_topics: string[] /* e.g. ['mobile','cta','not_secure','outdated'] */ }
    ```
    Report length is re-checked in code. If it's outside 300–600 characters, retry once with a correction note.
  - **Input:** a system prompt (role, plain-language rules, rating rubric, "not a script", language EN/HR), then a user message with the mobile screenshot (image block), page facts from steps 1–3 as compact JSON, and business context from the lead (type, city, Google rating and review count).
  - **Refusals:** check `stop_reason === 'refusal'` before reading content. Use server-side fallbacks (`betas: ['server-side-fallback-2026-07-01']`, `fallbacks: 'default'`).
  - No Claude server tools (web fetch or web search). The worker fetches the site itself, which is cheaper, predictable and testable.
- **Cost tracking:** store `input_tokens`, `output_tokens`, `model` and a computed `cost_estimate_usd` on every audit. Expected: about 10–15k input tokens and 1–3k output (thinking included), so roughly **$0.08–0.12 per audit on Opus 5.5** and **$0.04–0.06 on Sonnet 5.5**. Confirm with real data in M10.
- The prompt lives in `lib/audit/prompt.ts` with the report example from the concept doc as a style reference. **Don't put any user-controlled text into the system prompt.** Page content goes in the user message, clearly delimited as untrusted data.

---

## 7. Scheduled jobs

Scheduling uses **Supabase `pg_cron` + `pg_net`**, so it doesn't depend on the Vercel plan (Hobby cron is limited to once a day).

| Job | Schedule (UTC) | Target |
| --- | --- | --- |
| `notifications-cleanup` | 03:30 every day | SQL only, no `pg_net`: deletes notifications older than 90 days (M7) |
| `audit-worker-tick` | every minute | `POST {APP_URL}/api/audits/worker` |
| `morning-email` | every hour at :00 and :15 | `POST {APP_URL}/api/cron/morning-email`. `morning_email_recipients` picks users whose **local time is 08:xx** and who haven't been emailed on that local day, so it stays correct across daylight-saving changes and for every timezone. The run at :15 only catches what failed at :00. Scheduled at go-live with `supabase/setup/morning_email_cron.sql`. |

`APP_URL` and `CRON_SECRET` are stored in **Supabase Vault** and read by the cron SQL. The routes reject requests without `Authorization: Bearer ${CRON_SECRET}`.

**Morning email:** one Resend send per user, one after the other, only when they have something to list (DB.md §6 `morning_email_recipients`).
- **No duplicates:** a user is marked (`mark_morning_email_sent`) only after Resend took the email, so a failed one goes out in the next run. Each send has the idempotency key `morning/<user>/<local day>`, which Resend remembers for 24 hours. So if only the marking failed, the next run delivers nothing. If the content has changed since, Resend answers `invalid_idempotent_request`, which counts as sent.
- **One failure doesn't stop the others.** The route answers `{ sent, errors: { <code>: <count> } }` and logs the same. Never log an address, a row or Resend's message: the message can contain the address.
- **A missing env var** stops the run before anything is sent: without `CRON_SECRET` every call is a 401, without `APP_URL`, `RESEND_API_KEY` or `EMAIL_FROM` a 500.
- **To try it locally:** set your timezone in Settings to one where it is 08:xx, then `curl -X POST -H "Authorization: Bearer <CRON_SECRET>" http://localhost:3000/api/cron/morning-email`. `supabase/tests/m7_email_seed.sql` makes leads for it. A second email on the same local day needs `last_morning_email_on` cleared **and** a day without that key at Resend: another timezone with another date, or 24 hours.

---

## 8. Time, money and locale

- Timestamps are stored as `timestamptz` (UTC). Each user has a `timezone` (default `Europe/Zagreb`). Every "today / this week / this month" calculation happens **in SQL with the user's timezone** (`date_trunc('week', now() at time zone tz)`, so weeks start on Monday).
- Callback times are entered and shown in the caller's timezone.
- Money: `numeric(12,2)` plus a `currency char(3) default 'EUR'` column (ready for USD later). Formatting goes through `lib/money.ts` (`Intl.NumberFormat('hr-HR', { style: 'currency', currency })`).
- The UI is in English. Audit reports are in English or Croatian (`profiles.report_language`).

---

## 9. Environment variables

`.env.local` is not committed (`.env*` is in `.gitignore`). Keep `.env.example` up to date (added in M0).

| Variable | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | client + server | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | client + server | Publishable (anon) key |
| `SUPABASE_SECRET_KEY` | server only | Service role / secret key, used by `lib/supabase/admin.ts` only |
| `APP_URL` | server | Absolute base URL for email links and the worker self-call |
| `CRON_SECRET` | server (+ Vault) | Bearer secret for the worker and cron routes |
| `ANTHROPIC_API_KEY` | server | Claude API |
| `AUDIT_MODEL` | server | `claude-opus-5-5` (default) or `claude-sonnet-5-5` |
| `PAGESPEED_API_KEY` | server | Google PageSpeed Insights |
| `SERP_API_KEY` | server | Ranking check provider (M9) |
| `RESEND_API_KEY` | server | Morning email. A key with sending access only, limited to the sender's domain |
| `EMAIL_FROM` | server | The sender of the morning email: `CallScan <noreply@ivanzrno.me>` (in quotes in `.env.local`) |

---

## 10. Database workflow

- Schema changes are **migrations only**: `supabase/migrations/<timestamp>_<name>.sql`, applied with the Supabase MCP `apply_migration` (or `supabase db push`). Never change the schema with ad-hoc SQL.
- After every migration:
  1. Regenerate the types (Supabase MCP `generate_typescript_types` → `lib/supabase/database.types.ts`).
  2. Update [DB.md](DB.md): the schema sections and the **Migration log**.
  3. Run the Supabase advisors (`get_advisors`, security + performance) and fix what they flag.
- **RLS is on for every table**, with policies as described in DB.md. Use the `supabase` and `supabase-postgres-best-practices` skills in `.agents/skills/`.

---

## 11. Quality gates

Before marking a PRD checklist item done:
- `npm run lint` passes, `npx tsc --noEmit` passes, `npm run build` passes.
- Unit tests pass (`npx vitest run`) for anything in `lib/` that has tests.
- Manual check in the browser: dark and light themes, a desktop width and a ~390 px mobile width.
- Security check for new tables or RPCs: a caller session can't read other users' rows, and a caller can't call admin RPCs (test with a second account or `set local role authenticated` plus JWT claims in SQL).

---

## 12. Deployment

- Vercel project linked to the Git repo. Production deploys from `main`, and pull requests get preview deployments.
- Set all env vars in Vercel (Production + Preview). Preview deployments use the same Supabase project until a branch DB is needed (Supabase branching is available through MCP).
- The Supabase Auth **Site URL** and **redirect URLs** must include the production URL and `http://localhost:3000`.

### Go-live checklist (M7; for the owner, in this order)

Until these are done, every link in an email (invites, resets, the morning email) points to `localhost` and works only on the owner's computer, and no morning email is sent by itself.

1. **Vercel:** create the project from the Git repo and add every variable from `.env.example` (§9) for Production and Preview, with the real values from `.env.local`, except **`APP_URL` = the live address** (`https://…`, no trailing slash). Deploy, and open the live address once.
2. **Supabase → Authentication → URL Configuration:** *Site URL* = the live address; *Redirect URLs* keep `http://localhost:3000/**` and add `https://<live domain>/**`. Without that, Supabase falls back to the Site URL and the email links break.
3. **Morning email job:** open `supabase/setup/morning_email_cron.sql`, put in the live address and **the same `CRON_SECRET`** as in Vercel, run it in the SQL editor, then **close the tab without saving**, so the secret isn't kept in the editor's history. Check that `select jobname, schedule from cron.job` lists `morning-email`.
4. **The next morning** (after 08:15 in your timezone), check in the SQL editor:
   - `select status, return_message, start_time from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'morning-email') order by start_time desc limit 5`: `succeeded`.
   - `select status_code, content, created from net._http_response order by created desc limit 5`: `200` and `{"sent":…,"errors":{}}`. A `401` means the two `CRON_SECRET`s differ.
   - Resend → Emails: the morning email as *Delivered*, and in the inbox.
5. **One real invite from start to finish:** invite an address outside the Supabase organization, open the email on a phone, press **Continue**, finish onboarding, and sign in. The link should open the live address, not `localhost`.
