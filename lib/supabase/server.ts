import "server-only"

import { createServerClient } from "@supabase/ssr"
import { io } from "next/cache"
import { cookies } from "next/headers"

import type { Database } from "./database.types"
import { supabasePublishableKey, supabaseUrl } from "./env"

/**
 * Supabase client for Server Components, Server Actions and Route Handlers.
 * Runs as the signed-in user, so RLS applies. Create one per request.
 */
export async function createClient() {
  // supabase-js reads the clock (token expiry) before every request. io()
  // keeps that out of prerendering, including runtime prefetches where
  // cookies are available; at request time it resolves immediately.
  await io()
  const cookieStore = await cookies()

  return createServerClient<Database>(supabaseUrl(), supabasePublishableKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          )
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // proxy.ts refreshes the session, so this is safe to ignore.
        }
      },
    },
  })
}
