# M0: Foundation — implementation plan

## Status (2026-12-11)

- [x] 0. Housekeeping: branch renamed to `main`; `.env.local` keys renamed + `APP_URL`; `.env.example` (and `!.env.example` in `.gitignore`); deps installed; starter assets removed
- [x] 1. shadcn components installed (`hooks/use-mobile.ts` rewritten for lint, see Tech.md)
- [x] 2. Root layout, theme provider, fonts (latin-ext), metadata, `app/icon.svg`, `/` → `/dashboard`
- [x] 3. Colour tokens, `lib/status.ts`, `StatusBadge`, `WebsiteBadge`
- [x] 4. Supabase clients, `proxy.ts`, `lib/auth.ts`
- [x] 5. Migrations `20261211153838_base` + `20261211153847_is_admin_security_invoker` applied; types generated; advisors clean; RLS checked (10/10)
- [x] 5b. Seed: owner account created in the dashboard (profile made by the trigger), promoted to admin, username `ivan.zrno`
- [x] 6. Bare login + sign out
- [x] 7. App shell built
- [x] 8. Stub pages + `/dev/tokens`
- [x] 9. Docs updated (PRD, DB.md, Tech.md)
- Verification: lint / tsc / build ✅; signed-out redirects ✅; login validation + wrong-password error ✅; signed-in shell ✅ (admin group, user menu, bell, theme switch, icon-collapse, admin pages, badge tokens, 390 px sheet nav), dark + light. Log out not clicked (would end the owner's session).
- Fixed during verification: `Date.now()` prerender error from `getClaims()` (→ `await io()` in `getCurrentUser`); dev server logged Server Action args incl. the password (→ `logging.serverFunctions: false`, log deleted); Admin icon in collapsed sidebar closed the group (→ handled in `onOpenChange`).

Deviations: `is_admin()` is `security invoker`; `pg_cron`/`pg_net` deferred to M7/M8; sidebar state not persisted; RHF pulled into M0.

## Context

CallScan (internal cold-calling CRM, see `docs/PRD.md`) is still the bare create-next-app starter plus the shadcn preset. M0 lays the foundation every later milestone builds on: theme, app shell, Supabase wiring, auth gate, colour tokens and the first migration. Outcome: the owner can sign in, see the CallScan shell (sidebar, header, bell, user menu) with stub pages, in dark and light, desktop and 390 px; the DB has enums + `profiles` + `is_admin()` with RLS, and types are generated.

**Decisions from the owner (2026-12-11 Q&A, to be recorded in PRD):**
1. Status palette §4.3 confirmed; website badges: Web green, Social purple, **Booking teal**, No website muted.
2. Base migration creates **all enums**, `profiles`, `is_admin()`, `set_updated_at()`, profile-only signup trigger. `invites` + trigger extension come in M1.
3. `.env.local` exists; public sign-up is off; owner account exists in Supabase Auth.
4. A **bare login page moves into M0** (real styling, reset, onboarding stay in M1).
5. Admin = collapsible sidebar group (admin only); desktop sidebar collapses to icons.
6. Mobile nav = shadcn sidebar off-canvas sheet (revisit bottom bar in M10).
7. Web Audit shown in nav from day one (stub).
8. Bell = UI only ("No notifications"). User menu: username + role, theme switch, Settings, Log out. Theme toggle **also** in header.
9. Fonts: Noto Sans (text) + Geist Mono; drop Geist Sans. Wordmark "CallScan" + `RiPhoneFindLine`, matching favicon.
10. Rename branch `master` → `main`. **No commits/pushes** — the owner commits manually.

Current state found: `public` schema empty, no migrations; installed extensions: pgcrypto, uuid-ossp, pg_stat_statements, supabase_vault (citext / pg_cron / pg_net not installed). `.env.local` uses names `SUPABASE_PROJECT_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`.

---

## Steps

### 0. Housekeeping
- Copy this plan to `tasks/M0-foundation.md` (the owner's tasks folder) and tick steps there as they finish.
- `git branch -m master main` (no commit).
- **Rename two keys in `.env.local`** (values untouched) to the Tech.md names the browser client needs: `SUPABASE_PROJECT_URL` → `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` → `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Add `APP_URL=http://localhost:3000`.
- Create `.env.example` with every variable from Tech.md §9, empty values.
- Install deps: `next-themes`, `server-only`, `zod`, `react-hook-form`, `@hookform/resolvers` (RHF pulled forward from M1 for the login form).
- Remove starter assets: `public/{file,globe,next,vercel,window}.svg`, `app/favicon.ico`.

### 1. shadcn components (via shadcn MCP / `npx shadcn@latest add`)
`sidebar` (brings sheet, tooltip, separator, skeleton, input, `hooks/use-mobile`), `dropdown-menu`, `avatar`, `popover`, `badge`, `empty`, `card`, `field`, `label`, `collapsible`. Check each with MCP `view`/examples first; compose with the Base UI `render` prop, never `asChild`. No edits inside `components/ui/`.

### 2. Root layout, theme, fonts, metadata — `app/layout.tsx`
- Fonts: `Noto_Sans({ subsets: ['latin','latin-ext'], variable: '--font-sans' })` (latin-ext for č ć đ š ž), `Geist_Mono` → `--font-geist-mono`. Remove Geist Sans.
- `components/theme-provider.tsx` (`'use client'` wrapper of next-themes): `attribute="class"`, `defaultTheme="dark"`, `enableSystem`, `disableTransitionOnChange`. `<html suppressHydrationWarning>`.
- Metadata: `title: { default: 'CallScan', template: '%s · CallScan' }`, short description. `app/icon.svg` from the Remix `RiPhoneFindLine` path.
- `app/page.tsx` → `redirect('/dashboard')`.

### 3. Colour tokens — `app/globals.css`
- Add CSS vars in `:root` and `.dark`: `--status-{new,no-answer,call-later,demo-awaiting,demo-sent,pending-payment,sold,lost}` and `--site-{web,social,booking,none}` (oklch, tuned per theme for contrast).
- Register in `@theme inline` as `--color-status-*` / `--color-site-*` so classes like `bg-status-sold/15 text-status-sold` work. Palette change = this one file.
- `lib/status.ts`: label + order maps for `lead_status` and `website_kind` (typed from generated DB types), admin-only and positive-answer sets.
- `components/status-badge.tsx`, `components/website-badge.tsx`: shadcn `Badge` + `cva` variants per status/kind (tinted bg + text, always with a text label).

### 4. Supabase clients — `lib/supabase/`
- `server.ts`: `createServerClient<Database>` with `cookies()` `getAll`/`setAll` (try/catch in Server Components).
- `client.ts`: `createBrowserClient<Database>`.
- `admin.ts`: `import 'server-only'`, `createClient<Database>` with `SUPABASE_SECRET_KEY`, `auth: { persistSession: false, autoRefreshToken: false }`. Not used for user reads.
- `proxy.ts` (helper `updateSession(request)`): standard `@supabase/ssr` cookie bridge, `auth.getClaims()`; unauthenticated + non-public path → redirect `/login?next=…`; authenticated on `/login` → `/dashboard`. Public paths: `/login`, `/auth/*` (M1 adds reset/onboarding).
- Root `proxy.ts`: `export async function proxy(req) { return updateSession(req) }`; matcher excludes `_next/static`, `_next/image`, `icon.svg`, image files, and `api/(audits/worker|cron)` (secret-auth routes).
- `lib/auth.ts` (DAL, `server-only`): `getCurrentUser = cache(async () => …)` → `getClaims()` + `profiles` row → `{ id, email, username, role }` or `redirect('/login')`; `requireAdmin()`. React `cache()` for per-request dedupe; no `'use cache'` on user data.

### 5. Base migration — `supabase/migrations/<ts>_base.sql` (via MCP `apply_migration`)
Load `supabase` + `supabase-postgres-best-practices` skills first.
- `create extension if not exists citext with schema extensions`. (pg_cron / pg_net deferred to M7/M8 when first used — note in DB.md.)
- All 13 enums from DB.md §1.
- `public.set_updated_at()` trigger fn (`set search_path = ''`).
- `public.profiles` exactly per DB.md §2.1 (FK `auth.users` on delete cascade; `username extensions.citext unique` + check `^[a-z0-9_.-]{3,30}$`; `audit_daily_limit int default 10 check (>= 0)`; etc.) + `set_updated_at` trigger.
- RLS on; policies: `select` to `authenticated` using `true`; `update` to `authenticated` using/with check `id = (select auth.uid())`. Privileges: `revoke all on profiles from anon`; `revoke insert, update, delete on profiles from authenticated`; `grant update (username, timezone, report_language, morning_email_enabled) on profiles to authenticated`.
- `public.is_admin()`: `stable security definer`, `set search_path = ''`, checks role `admin` and `is_active`. `revoke execute … from public, anon`; grant to `authenticated`.
- `public.handle_new_user()` (security definer, execute revoked from public/anon/authenticated) + trigger `on_auth_user_created` after insert on `auth.users` → `insert into public.profiles (id) … on conflict do nothing`.
- **Backfill** existing auth users (the owner already exists): `insert into public.profiles (id) select id from auth.users on conflict do nothing`.

Afterwards: generate types → `lib/supabase/database.types.ts`; run `get_advisors` (security + performance) and fix findings.

**Seed (DB.md §8, data not schema, via `execute_sql`):** list `auth.users` ids, confirm the owner with the user, then `update public.profiles set role = 'admin' where id = '<owner uid>'`.

### 6. Bare login (pulled from M1) — `app/(auth)/`
- `(auth)/layout.tsx`: centered minimal layout with the wordmark.
- `(auth)/login/page.tsx` + `features/auth/components/login-form.tsx` (`'use client'`): shadcn `Card` + `Field`/`Input`/`Button`, RHF + zod (`features/auth/schemas.ts`).
- `features/auth/actions.ts` (`'use server'`): `signIn` (zod → `signInWithPassword` → `{ ok:false, error:'Wrong email or password' }` or `redirect(next ?? '/dashboard')`), `signOut` (→ `/login`).

### 7. App shell — `app/(app)/` + `components/app-shell/`
- `(app)/layout.tsx`: `SidebarProvider` (default open; cookie-persisted state skipped to keep the shell static) → `AppSidebar` + `SidebarInset` with `AppHeader` and `{children}`. Only user-dependent pieces read the session, each inside `<Suspense>` with `Skeleton` fallbacks, so the shell prerenders.
- `app-sidebar.tsx`: `collapsible="icon"`; header = wordmark; main nav: Dashboard (`RiDashboardLine`), Lists (`RiListCheck2`), Web Audit (`RiGlobalLine`), Payments (`RiWallet3Line`); **Admin** `Collapsible` group (Users, Queue, Sales, Invites, Follow-ups) rendered by a Suspense'd server component only when `role === 'admin'`. Active item via a small client `NavLink` using `usePathname`. Mobile: built-in sheet; close on navigate.
- `app-header.tsx`: `SidebarTrigger`, spacer, `ThemeToggle` (icon button + `DropdownMenu` radio: Dark / Light / System), `NotificationBell` (`Popover` + `Empty` "No notifications"), `UserMenu`.
- `user-menu.tsx`: `Avatar` initials, username (fallback email until onboarding exists) + role, theme radio group, Settings link, Log out (calls `signOut`). Data passed from a Suspense'd server parent via `getCurrentUser()`.
- `(app)/admin/layout.tsx`: `requireAdmin()` inside Suspense (else `notFound()`); RLS remains the real boundary.

### 8. Stub pages
Shared `components/coming-soon.tsx` (shadcn `Empty`, icon, "Coming soon", milestone hint). Pages: `dashboard`, `lists`, `audits`, `payments`, `settings`, `admin/{users,queue,sales,invites,follow-ups}`; each exports `metadata.title`. Plus dev-only `app/(app)/dev/tokens/page.tsx` showing every status and website badge (`notFound()` in production) for the theme check.

### 9. Docs (part of done)
- **PRD:** tick M0 items in §17 with notes (login moved from M1; pg_cron/pg_net deferred; sidebar state not persisted); §4.3 drop "proposed", add website badge colours incl. Booking teal; remove open question #1; record decisions 5–8 (nav, mobile sheet, bell, user menu).
- **DB.md:** status line, extensions note, migration log row, §8 seed note (backfill).
- **Tech.md:** deps table (RHF/resolvers → M0), structure (`admin/follow-ups`, `components/app-shell`, `lib/auth.ts`, `lib/status.ts`, `app/(app)/dev`), env names.
- Update memory (`project-callscan.md`) with the M0 decisions.

---

## Verification
1. `npm run lint`, `npx tsc --noEmit`, `npm run build` all pass (watch for Cache Components "blocking route"/missing-Suspense errors).
2. Supabase: `list_tables` shows `profiles` with RLS; `get_advisors` clean. RLS checks with `execute_sql` in a transaction: `set local role authenticated` + `request.jwt.claims` for the owner and for a fake uid → can select profiles; can update own `username`; **cannot** update `role` (permission denied) or another user's row (0 rows); `anon` select denied; `is_admin()` true for owner, false otherwise.
3. Browser (Claude in Chrome, `npm run dev`): `/dashboard` while signed out → `/login`; wrong password shows the error; correct login → dashboard shell; Admin group visible for the owner; every nav link opens its stub; bell popover and user menu open; theme switch works from header and menu; Log out → `/login`. Repeat in dark + light, at desktop width and ~390 px (sidebar becomes sheet). Check `/dev/tokens` badges in both themes for contrast.
4. Final: AGENTS.md Next.js feedback pass (`npx --no-install next internal agent-feedback-instructions`) if any candidates came up.

## Critical files
`app/layout.tsx`, `app/globals.css`, `app/page.tsx`, `proxy.ts`, `lib/supabase/{server,client,admin,proxy}.ts`, `lib/supabase/database.types.ts`, `lib/auth.ts`, `lib/status.ts`, `components/{theme-provider,status-badge,website-badge,coming-soon}.tsx`, `components/app-shell/*`, `features/auth/*`, `app/(auth)/*`, `app/(app)/*`, `supabase/migrations/<ts>_base.sql`, `.env.example`, `docs/{PRD,DB,Tech}.md`. Reuse `cn` from `lib/utils.ts`.
