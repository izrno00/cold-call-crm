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

How the links work: each link is `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=<type>`. `RedirectTo` is `APP_URL/auth/confirm`, set by the app, so the same templates work on localhost and in production. `app/auth/confirm/route.ts` verifies the token (`verifyOtp`), signs the user in, and sends them on by type:

| `type` | Goes to |
| --- | --- |
| `invite` | `/onboarding` |
| `recovery` | `/reset-password` (or `/onboarding` if the user hasn't finished it) |
| `email_change` | `/settings` |

An expired or used link goes to `/login?error=link_invalid`.

## 4. Sending limits

Until custom SMTP (Resend) is set up in M7, Supabase's built-in mailer:
- only delivers to **members of the Supabase organization** (Dashboard → Organization → Team), and
- sends about **2 emails per hour** for the whole project.

So test invites need an address that is an org member, and real callers can't be invited until SMTP is configured.
