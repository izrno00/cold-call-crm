# M1: Auth and accounts — implementation plan

## Status

**Done** (2026-12-11 to 2026-12-12).

- [x] 0. Supabase dashboard setup (owner, with the checklist and templates from step 1; confirmed by the owner 2026-12-12)
- [x] 1. Email templates + dashboard checklist written
- [x] 2. shadcn components and deps (`sonner`, `vitest`)
- [x] 3. Migration `20261211162418_invites` applied; types regenerated; advisors clean. RLS checked read-only (policies/grants); write-path SQL checks were declined, see Verification
- [x] 4. `/auth/confirm` route and proxy/auth gate changes
- [x] 5. Login polish, forgot password, reset password
- [x] 6. Onboarding page
- [x] 7. Admin Invites page (send, resend, revoke)
- [x] 8. Settings page (profile, email, password, preferences, log out)
- [x] 9. Unit tests for `lib/` logic (safe-next-path, username, timezones, relative-time, auth-errors)
- [x] 10. Docs updated (PRD, DB.md, Tech.md; `.env.example` unchanged, `APP_URL` was already there)
- [x] Verification:
  - [x] lint / tsc / build / vitest pass
  - [x] Browser, signed in as the owner: Settings (username check + format error, timezone search and save, language, morning email, theme via label, wrong current password rejected), Invites (empty state, "already has an account" error), `?toast=` flash; dark + light; 390 px (in a same-origin iframe, because the window is maximized)
  - [x] Signed-out routes via HTTP: `/login` and `/forgot-password` render; `/onboarding`, `/reset-password`, `/admin/*` redirect to login; bad, missing and unsupported email links → `/login?error=link_invalid`
  - [x] RLS read-only: policies, grants (no `anon`), triggers, function execute rights
  - [x] **Owner** (confirmed 2026-12-12): dashboard setup (step 0), then the email flows end to end: invite → onboarding → Accepted; resend; revoke (old link fails); forgot/reset password; email change; a caller can't open `/admin/invites`
  - [x] Rolled-back SQL checks of the write paths, run by the owner in the SQL editor (2026-12-11), all 13 as expected: admin can select/insert/update invites (`invited_by` defaults to the admin); duplicate pending email blocked (case-insensitive); a caller sees 0 invites, updates/deletes 0 rows, can't insert, can't change their own role; bad timezone rejected, valid one saved; setting a username marks the invite accepted; `anon` denied

### Deviations from the plan
- Email links carry no `next=`: `redirectTo` is always `APP_URL/auth/confirm` and the confirm route picks the destination by link type. Nothing to tamper with, and recovery links for users who haven't finished onboarding go to `/onboarding` through `/reset-password`.
- Forgot password shows its "If an account exists…" message inline instead of redirecting to `/login?reset=sent`.
- Added `/auth/signout` (route handler) so a session whose account was deleted (revoked invite) is cleared instead of looping between `/login` and `/dashboard`.
- `createClient()` (server) now awaits `io()`: the Invites list hit a Cache Components "`Date.now()` while prerendering" error, coming from supabase-js's token-expiry check.
- `@types/node` `^20` → `^24` (vitest 5 requirement). `components/ui/spinner.tsx` got a one-line type fix (see Tech.md).
- Log out now signs out this device only (`scope: 'local'`), not every session.

## Context

M0 left a bare email + password login, Log out, `proxy.ts` with auth redirects, `lib/auth.ts` (`getCurrentUser`, `requireAdmin`), a `profiles` table (username null until onboarding) and stub pages for Settings and Invites. M1 turns this into the full account flow: invite-only sign-up, onboarding, password reset and Settings.

**Decisions from the owner (2026-12-11, M1 Q&A):**
1. **Email:** Supabase's built-in mailer in M1; Resend SMTP stays in M7. *(See the limit under "Risks": the built-in mailer only delivers to members of the Supabase organization.)*
2. **Templates:** Claude writes short CallScan-branded templates (Invite, Reset password, Change email) and a dashboard checklist. The owner pastes them in and changes the settings.
3. **Invite links** last **24 hours**. *Resend* sends a fresh link. *Revoke* deletes the account the invite created (only if onboarding isn't finished).
4. **Invites always create callers.** Making someone admin stays a manual SQL step.
5. **Passwords:** at least 8 characters, no other rules, show/hide toggle. Changing the password in Settings asks for the current one and signs out other devices.
6. **Onboarding** asks for a username (3–30 chars, `a-z 0-9 _ . -`, live "taken" check) and a password. Timezone defaults to Europe/Zagreb. Users without a username are always sent to onboarding.
7. **Settings:** theme is per device (next-themes, not stored in the DB). Timezone is a **searchable list of all IANA timezones with Europe/Zagreb first**. Report language and the morning email switch are saved now (used in M8 / M7).
8. **Email change** is confirmed by the **new address only** (Supabase "Secure email change" off). The old email stays until it's confirmed.
9. **Deactivation is moved to M5** (with the Users page). No deactivation, Users page or reactivation in M1.
10. **Errors never reveal whether an email has an account:** login says "Wrong email or password"; forgot password always says "If an account exists, we sent a link". Reactivation and the "This account has been deactivated" message come with deactivation in M5.

---

## Steps

### 0. Supabase dashboard (owner, manual)
The Supabase MCP can't change auth settings, so the owner does this once, following the checklist from step 1:
- **Auth → Sign In / Providers → Email:** *Allow new users to sign up* **off** (already off); *Confirm email* on; *Secure email change* **off**; *Minimum password length* **8**; *Email OTP expiration* **86400** (24 h; this also covers reset links).
- **Auth → URL Configuration:** Site URL = production URL (localhost until there is one); Redirect URLs: `http://localhost:3000/**` and `https://<prod-domain>/**`.
- **Auth → Email Templates:** paste *Invite user*, *Reset password*, *Change email address*.

### 1. Email templates + checklist — `supabase/templates/` (new folder, kept in git)
- `invite.html`, `recovery.html`, `email-change.html`: plain, short, CallScan wordmark as text, one button, a "link expires in 24 hours" line, and a "didn't expect this? ignore it" line.
- Links use the token-hash flow (works with SSR, no tokens in the URL fragment):
  `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=invite` (and `type=recovery` / `type=email_change`). `RedirectTo` comes from the app (`APP_URL/auth/confirm?next=…`), so the same templates work on localhost and in production.
- `supabase/templates/README.md`: the step 0 checklist plus which template goes where.

### 2. shadcn components and deps
- Look up each component in the shadcn MCP (view and examples) first. Base UI `render` prop, no `asChild`, no edits in `components/ui/`.
- Add: `sonner` (toasts; pulled forward from M3), `table` (invites list), `alert-dialog` (revoke confirm), `switch` (morning email), `radio-group` or `select` (report language, theme), `combobox` (timezone search), `input-group` (password show/hide), `spinner` if available.
- Mount `<Toaster />` in `app/layout.tsx` (theme-aware).
- Dev dependency `vitest` (pulled forward from M2) + `"test": "vitest run"` script.

### 3. Migration `<ts>_invites` (load the `supabase` + `supabase-postgres-best-practices` skills first)
- **`public.invites`** per DB.md §2.2, plus `last_sent_at timestamptz` (for "sent 3 h ago" and resend) and `revoked_at`.
  - `email extensions.citext not null`; partial unique index on `(email) where status = 'pending'`.
  - `user_id uuid references public.profiles(id) on delete set null` (set when the invite is sent, because Supabase creates the auth user at invite time).
  - `invited_by uuid references public.profiles(id)`; index on `invited_by` and `user_id` (FK indexes).
  - RLS on. `select / insert / update / delete` to `authenticated` only `using ((select public.is_admin()))`. Nothing for `anon`.
- **Acceptance trigger** (deviation from DB.md §5, which planned it in `handle_new_user`): because `inviteUserByEmail` inserts the auth user immediately, `handle_new_user` fires at *invite* time, not acceptance. Instead, `on_profile_onboarded` (after update of `username` on `profiles`, when `old.username is null and new.username is not null`) sets the matching pending invite to `accepted`, `accepted_at = now()`. Security definer, `search_path = ''`, execute revoked from API roles.
- **Timezone guard:** a `before insert or update of timezone` trigger on `profiles` that rejects names not in `pg_timezone_names`. Users can update `timezone` directly (column grant), and one bad value would break the per-user SQL time maths and the M7 morning-email query.
- **Username availability helper:** none needed. `profiles` is readable by every signed-in user and `username` is citext, so the live check is a plain RLS-scoped select.
- Afterwards: regenerate `lib/supabase/database.types.ts`, run `get_advisors` (security + performance), fix findings.
- **RLS checks** (`execute_sql` in a rolled-back transaction with `set local role authenticated` + `request.jwt.claims`): admin can select/insert/update/delete invites; a caller (fake uid) sees 0 rows and can't insert; `anon` is denied; the onboarding trigger marks the invite accepted; a bad timezone is rejected.

### 4. `/auth/confirm` and the auth gate
- **`app/auth/confirm/route.ts`** (GET Route Handler; read `node_modules/next/dist/docs/` on route handlers and `redirect` first): reads `token_hash`, `type` (`invite | recovery | email_change`) and `next`, calls `supabase.auth.verifyOtp({ type, token_hash })`, then redirects to `safeNextPath(next)`. On failure → `/login?error=link_invalid` ("This link has expired or was already used.").
- **`lib/supabase/proxy.ts`:**
  - Public paths: `/login`, `/forgot-password`, `/auth/*`.
  - `/onboarding` and `/reset-password` need a session but are **not** bounced to `/dashboard` when signed in.
- **Onboarding gate in `lib/auth.ts`:** `getCurrentUser()` redirects to `/onboarding` when `username` is null. The user menu (on every app page) and every real page call it, so no app page is reachable without a username. A new `getSessionUser()` (same checks, no onboarding redirect) is used by `/onboarding` and `/reset-password`. `/onboarding` sends already-onboarded users to `/dashboard`.
- Update `displayName()` comments; the email fallback stays for safety.

### 5. Login, forgot password, reset password — `app/(auth)/`, `features/auth/`
- **Login:** add a "Forgot password?" link, the password show/hide toggle, and messages from `?error=link_invalid` and `?reset=sent`. Keep "Wrong email or password."
- **`/forgot-password`:** email field → Server Action `requestPasswordReset` → `resetPasswordForEmail(email, { redirectTo: APP_URL + '/auth/confirm?next=/reset-password' })`. Always shows "If an account exists for that email, we sent a reset link." (Supabase errors are logged, not shown.)
- **`/reset-password`:** new password + confirm (min 8) → `updateUser({ password })` → `signOut({ scope: 'others' })` → `/dashboard` with a toast "Password updated".
- Schemas in `features/auth/schemas.ts`: one shared `passwordSchema` (min 8, max 72, the bcrypt limit).

### 6. Onboarding — `app/(auth)/onboarding/page.tsx`
- Card: "Welcome to CallScan", the invited email (read-only), **Username** (live check debounced ~400 ms: "Available" / "Taken" / format hint), **Password** + **Confirm password**.
- Server Action `completeOnboarding`: zod (username regex, lower-cased; password schema) → `updateUser({ password })` → `profiles.update({ username })` with the user's client (RLS + column grant) → unique-violation (`23505`) mapped to "That username is taken" → `redirect('/dashboard')`.
- The onboarding trigger (step 3) marks the invite accepted.

### 7. Admin Invites page — `app/(app)/admin/invites/`, `features/invites/`
- **Form:** email + "Send invite". Server Action `sendInvite`:
  1. `requireAdmin()`; zod email.
  2. Reject if the email already has an onboarded account ("This email already has an account").
  3. Admin client `auth.admin.inviteUserByEmail(email, { redirectTo: APP_URL + '/auth/confirm?next=/onboarding' })` → returns the new user id.
  4. Insert the `invites` row with the **user's** client (RLS enforces admin).
  5. `revalidatePath`, toast "Invite sent to …".
- **Table** (`features/invites/queries.ts`, RLS-scoped): email, status badge (Pending / Accepted / Revoked), sent (relative time), accepted date; pending first. Mobile: rows become cards.
- **Resend** (pending only): calls `inviteUserByEmail` again (Supabase resends while the user is unconfirmed) and updates `last_sent_at`. If the invitee already opened the link but didn't finish onboarding (user confirmed, no username), Supabase refuses a second invite; then send a reset email with `next=/onboarding` instead, which lands on the same onboarding page.
- **Revoke** (pending only, `AlertDialog` confirm): admin client `auth.admin.deleteUser(user_id)` only if the profile has no username (cascade removes the profile; `user_id` becomes null), then status `revoked`, `revoked_at = now()`.
- Empty state: shadcn `Empty` "No invites yet".
- Supabase error mapping: rate limit → "Too many emails right now. Try again in an hour." (built-in mailer).

### 8. Settings — `app/(app)/settings/`, `features/settings/`
Stacked cards, each with its own form (RHF + zod + `Field`), each read inside `<Suspense>` with a `Skeleton`:
- **Profile:** username (same rules and live check as onboarding) → `profiles.update`. Email: current email shown; "Change email" → `updateUser({ email }, { emailRedirectTo: APP_URL + '/auth/confirm?next=/settings' })` → "Check your new inbox to confirm". The page shows "Pending: new@…" while `new_email` is set on the auth user.
- **Password:** current, new, confirm. The current password is checked with `signInWithPassword` on a throwaway, non-persisting supabase-js client, then `updateUser({ password })` and `signOut({ scope: 'others' })`.
- **Preferences:**
  - Timezone: `Combobox` over `Intl.supportedValuesOf('timeZone')`, Europe/Zagreb pinned first, label with the UTC offset. Validated in the action against the same list (and the DB trigger).
  - Audit report language: English / Croatian.
  - Morning summary email: `Switch`, saved immediately (toast).
  - Theme: Dark / Light / System, per device (reuses `components/app-shell/theme-options.tsx`).
- **Log out** button (existing `signOut`).
- Remove the M1 `ComingSoon` stubs from Settings and Invites.

### 9. Unit tests (vitest) — `lib/`
- `lib/timezones.ts`: list with Zagreb first, no duplicates, offset label format.
- `safeNextPath` (moved to `lib/safe-next-path.ts`): rejects `//evil`, `/\evil`, absolute URLs; accepts `/lists?x=1`.
- `lib/username.ts`: the regex + normalization (trim, lower-case) shared by onboarding and Settings.

### 10. Docs (part of done)
- **PRD:** tick M1 items; §17 move "Deactivate user" to M5 (with reactivation and the deactivated-login message); §5 add invite expiry, revoke, resend, admin-only-by-SQL, password rules, email-change confirmation by the new address; §13 timezone list and per-device theme.
- **DB.md:** §2.2 `invites` (new columns), §2.1 timezone trigger, §4 invites policies, §5 replace the planned `handle_new_user` extension with `on_profile_onboarded`, migration log row.
- **Tech.md:** §4 auth flow (token-hash templates, `/auth/confirm`, onboarding gate, resend fallback, revoke), structure (`features/invites`, `features/settings`, `supabase/templates`), deps table (sonner, vitest → M1).

---

## Verification
1. `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npx vitest run` pass.
2. Supabase: advisors clean; RLS checks from step 3.
3. Browser (Claude in Chrome, `npm run dev`), dark + light, desktop + 390 px:
   - Login: wrong password error, "Forgot password?" → generic message, expired-link message.
   - Invite a test address → email arrives → link → onboarding (taken username shows an error) → dashboard; invite shows Accepted.
   - Resend and Revoke on a pending invite; a revoked link fails with the expired message.
   - A user without a username can't reach `/dashboard` (sent to onboarding).
   - Reset password end to end; other sessions signed out.
   - Settings: username change, timezone search, language, morning email switch, theme, password change (wrong current password rejected), email change sends to the new address.
   - A caller can't open `/admin/invites` (404).
4. AGENTS.md Next.js feedback pass if any candidates came up.

## Risks / notes
- **Built-in mailer limit:** Supabase's default email service only sends to addresses that are **members of the Supabase organization**, at about 2 emails per hour. End-to-end invite tests need either a test address added to the org (Supabase dashboard → Organization → Team) or Resend SMTP set up earlier than M7. Real callers can't be invited until one of those is done.
- **Link scanners:** some corporate mail filters open links before the user does, which uses up a one-time token. Gmail doesn't. If it happens, switch `/auth/confirm` to a page with a "Continue" button that verifies on POST.
- **Onboarding redirect** happens inside the Suspense'd user menu, so a user without a username may see the shell for a moment before being redirected. Accepted for a one-time screen.

## Critical files
`lib/supabase/proxy.ts`, `lib/auth.ts`, `lib/{timezones,username,safe-next-path}.ts`, `app/auth/confirm/route.ts`, `app/(auth)/{login,forgot-password,reset-password,onboarding}/page.tsx`, `features/auth/*`, `features/invites/*`, `features/settings/*`, `app/(app)/admin/invites/page.tsx`, `app/(app)/settings/page.tsx`, `app/layout.tsx` (Toaster), `supabase/migrations/<ts>_invites.sql`, `supabase/templates/*`, `docs/{PRD,DB,Tech}.md`.
