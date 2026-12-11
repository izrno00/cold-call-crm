// Public Supabase settings, safe for both server and browser bundles.
// NEXT_PUBLIC_* values are inlined at build time, so they must be read
// with literal property access (no dynamic process.env[name]).

export function supabaseUrl(): string {
  const value = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!value) throw new Error("Missing env var NEXT_PUBLIC_SUPABASE_URL")
  return value
}

export function supabasePublishableKey(): string {
  const value = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!value)
    throw new Error("Missing env var NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY")
  return value
}
