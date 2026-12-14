/**
 * For a sign-in to a deactivated account (PRD §5). The one message that does
 * say something about an account, because the owner asked for it.
 */
export const ACCOUNT_DEACTIVATED = "This account has been deactivated. Contact your admin."

/** Where a session of a deactivated account ends up: the login form shows the message. */
export const DEACTIVATED_LOGIN_PATH = "/login?error=deactivated"

/** Plain-language messages for Supabase Auth error codes we expect to hit. */
const MESSAGES: Record<string, string> = {
  weak_password: "Choose a stronger password (at least 8 characters).",
  same_password: "The new password must be different from the current one.",
  email_exists: "This email already has an account.",
  email_address_invalid: "That email address isn't valid.",
  over_email_send_rate_limit:
    "Too many emails right now. Try again in an hour.",
  over_request_rate_limit: "Too many attempts. Wait a minute and try again.",
}

/**
 * Message for a Supabase Auth error, or `fallback` for anything unexpected.
 * Never pass through Supabase's own text, which can reveal whether an email
 * has an account.
 */
export function authErrorMessage(
  error: { code?: string; status?: number } | null | undefined,
  fallback: string
): string {
  if (!error) return fallback
  if (error.code && error.code in MESSAGES) return MESSAGES[error.code]
  if (error.status === 429) return MESSAGES.over_request_rate_limit
  return fallback
}
