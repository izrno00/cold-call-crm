import "server-only"

/** Absolute base URL of the app (no trailing slash), for links in emails. */
export function appUrl(): string {
  const value = process.env.APP_URL
  if (!value) throw new Error("Missing env var APP_URL")
  return value.replace(/\/+$/, "")
}

/**
 * Where Supabase email links land. The templates in supabase/templates append
 * `?token_hash=…&type=…`, and app/auth/confirm/route.ts verifies them.
 */
export function authConfirmUrl(): string {
  return `${appUrl()}/auth/confirm`
}
