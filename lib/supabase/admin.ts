import "server-only"

import { createClient } from "@supabase/supabase-js"

import type { Database } from "./database.types"
import { supabaseUrl } from "./env"

/**
 * Service-role client. BYPASSES RLS.
 * Only for admin-only server work (invites, banning users, background jobs).
 * Never use it for user-facing reads, and never import it in client code.
 */
export function createAdminClient() {
  const secretKey = process.env.SUPABASE_SECRET_KEY
  if (!secretKey) throw new Error("Missing env var SUPABASE_SECRET_KEY")

  return createClient<Database>(supabaseUrl(), secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  })
}
