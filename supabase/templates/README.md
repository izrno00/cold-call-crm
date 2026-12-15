# Supabase Auth setup (dashboard, one-time)

The Supabase MCP can't change Auth settings, so these are set by hand in the Supabase dashboard. Redo them for any new Supabase project.

## 1. Auth → Sign In / Providers → Email

| Setting | Value |
| --- | --- |
| Allow new users to sign up | **Off** (invite-only) |
| Confirm email | On |
| Secure email change | **Off** (only the new address confirms a change) |
| Secure password change | **Off** (the default). Settings asks for the current password itself; with this on, password changes fail for sessions older than 24 h |
| Minimum password length | **8** (no other character rules) |
| Prevent use of leaked passwords | Optional (paid plans only). The Supabase security advisor flags it while off |
| Email OTP expiration | **86400** seconds (24 h; covers invite, reset and email-change links) |

## 2. Auth → URL Configuration

| Setting | Value |
| --- | --- |
| Site URL | The production URL (use `http://localhost:3000` until there is one) |
| Redirect URLs | `http://localhost:3000/**` and `https://<prod-domain>/**` |

The app sends `APP_URL/auth/confirm` as the redirect URL. **If that URL isn't allowed here, Supabase falls back to the Site URL and the email links break.**

## 3. Auth → Email Templates

Paste the file contents into the matching template and set the subject.

| Template | File | Subject |
| --- | --- | --- |
| Invite user | [invite.html](invite.html) | You're invited to CallScan |
| Reset password | [recovery.html](recovery.html) | Reset your CallScan password |
| Change email address | [email-change.html](email-change.html) | Confirm your new CallScan email |

How the links work: each link is `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=<type>`. `RedirectTo` is `APP_URL/auth/confirm`, set by the app, so the same templates work on localhost and in production. That page (`app/(auth)/auth/confirm/page.tsx`) only shows a **Continue** button: opening the link changes nothing, so a mail scanner that opens it first can't use it up. Continue verifies the token (`verifyOtp`), signs the user in, and sends them on by type:

| `type` | Goes to |
| --- | --- |
| `invite` | `/onboarding` |
| `recovery` | `/reset-password` (or `/onboarding` if the user hasn't finished it) |
| `email_change` | `/settings` |

An expired or used link goes to `/login?error=link_invalid` (to the dashboard with the same message if someone is already signed in). The page is `noindex` and sends no `Referer`, since its URL carries the token.

## 4. Sending through Resend (custom SMTP)

Supabase's built-in mailer only delivers to members of the Supabase organization, about 2 emails an hour. Auth emails (invite, reset, email change) go through **Resend** instead, from `CallScan <noreply@ivanzrno.me>`. The domain `ivanzrno.me` is already verified in Resend.

1. **Resend:**
   - Create a **second API key only for Supabase**: permission *Sending access*, limited to the domain `ivanzrno.me`. Don't reuse the morning email's `RESEND_API_KEY`, so either can be revoked alone.
   - Domains → `ivanzrno.me` → turn **click tracking** and **open tracking** off. Click tracking rewrites the links, which breaks the token and would itself count as an open.
   - If the domain has no DMARC record yet, add one at the DNS host: `TXT` on `_dmarc.ivanzrno.me` with `v=DMARC1; p=none;`. Gmail and Yahoo expect it from senders.
2. **Supabase → Authentication → Emails → SMTP Settings:** turn on *Enable custom SMTP* and set:

   | Setting | Value |
   | --- | --- |
   | Sender email | `noreply@ivanzrno.me` |
   | Sender name | `CallScan` |
   | Host | `smtp.resend.com` |
   | Port | `465` |
   | Username | `resend` |
   | Password | the Supabase key from step 1 |
3. **Supabase → Authentication → Rate Limits:** with custom SMTP, *Rate limit for sending emails* starts at **30 an hour** for the whole project. That's enough for a small team; raise it here if invites ever hit it.
4. **Supabase → Authentication → Emails → Templates:** check that the three templates and subjects are still the ones in the table in §3. Turning on SMTP doesn't change them, but compare once.
5. **Check it:** invite an address outside the Supabase organization, then look at the email in Resend → Emails (status *Delivered*) and in the inbox: not in spam, and *Show original* says SPF and DKIM `PASS`.

Never paste the key anywhere but the SMTP password field; it isn't in `.env.local` and the app never reads it.
