import "server-only"

import { cache } from "react"

import { getCurrentUser } from "@/lib/auth"
import type { Enums } from "@/lib/supabase/database.types"
import { createClient } from "@/lib/supabase/server"

export type Settings = {
  username: string
  isAdmin: boolean
  /** Current sign-in email (fresh from Auth, not the possibly stale JWT). */
  email: string
  /** Set while an email change waits for confirmation. */
  pendingEmail: string | null
  timezone: string
  reportLanguage: Enums<"report_language">
  morningEmailEnabled: boolean
}

/** Deduped per request: the Settings page reads it in two Suspense boundaries. */
export const getSettings = cache(async (): Promise<Settings> => {
  const user = await getCurrentUser()
  const supabase = await createClient()

  const [{ data: auth }, { data: profile, error }] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("profiles")
      .select("timezone, report_language, morning_email_enabled")
      .eq("id", user.id)
      .single(),
  ])
  if (error) throw new Error(`getSettings: ${error.message}`)

  return {
    username: user.username,
    isAdmin: user.role === "admin",
    email: auth.user?.email ?? user.email,
    pendingEmail: auth.user?.new_email ?? null,
    timezone: profile.timezone,
    reportLanguage: profile.report_language,
    morningEmailEnabled: profile.morning_email_enabled,
  }
})
