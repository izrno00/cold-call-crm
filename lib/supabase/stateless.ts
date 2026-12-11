import "server-only"

import { createClient } from "@supabase/supabase-js"

import type { Database } from "./database.types"
import { supabasePublishableKey, supabaseUrl } from "./env"

/**
 * Throwaway client with the publishable key that never reads or writes
 * cookies. Use it for auth calls that must not touch the current session:
 * - checking a password (signInWithPassword) before changing it,
 * - sending reset emails (no PKCE verifier cookie left on the sender).
 * RLS applies as anon (or as whoever it signs in).
 */
export function createStatelessClient() {
  return createClient<Database>(supabaseUrl(), supabasePublishableKey(), {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      flowType: "implicit",
    },
  })
}
