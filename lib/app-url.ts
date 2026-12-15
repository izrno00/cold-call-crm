import "server-only"

/** Absolute base URL of the app (no trailing slash), for links in emails. */
export function appUrl(): string {
  const value = process.env.APP_URL
  if (!value) throw new Error("Missing env var APP_URL")
  return value.replace(/\/+$/, "")
}

/**
 * Where Supabase email links land. The templates in supabase/templates append
 * `?token_hash=…&type=…`, and app/(auth)/auth/confirm/page.tsx shows a Continue button that verifies them.
 */
export function authConfirmUrl(): string {
  return `${appUrl()}/auth/confirm`
}
