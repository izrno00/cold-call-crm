import "server-only"

import { io } from "next/cache"
import { notFound, redirect } from "next/navigation"
import { cache } from "react"

import type { Enums } from "@/lib/supabase/database.types"
import { createClient } from "@/lib/supabase/server"

export type SessionUser = {
  id: string
  email: string
  /** Null until onboarding sets it. */
  username: string | null
  role: Enums<"user_role">
  /** IANA name, e.g. `Europe/Zagreb`. Times are shown in it. */
  timezone: string
}

/** A user who finished onboarding, so they always have a username. */
export type CurrentUser = SessionUser & { username: string }

/**
 * The signed-in user, verified from the JWT (getClaims) plus their profile,
 * whether or not they finished onboarding. Only /onboarding and
 * /reset-password should use this directly; everything else uses
 * getCurrentUser(). Deduped per request. Reads cookies, so call it inside a
 * <Suspense> boundary.
 */
export const getSessionUser = cache(async (): Promise<SessionUser> => {
  // getClaims() checks the token expiry against the current time. io() keeps
  // that out of prerendering (it suspends there; resolves at request time).
  await io()
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getClaims()
  const claims = data?.claims
  if (error || !claims?.sub) redirect("/login")

  const { data: profile } = await supabase
    .from("profiles")
    .select("username, role, is_active, timezone")
    .eq("id", claims.sub)
    .maybeSingle()

  // The token is still valid but the account is gone (revoked invite) or
  // deactivated. Clear the session in a route handler (pages can't write
  // cookies), otherwise proxy.ts would bounce /login back to /dashboard.
  if (!profile) redirect("/auth/signout")
  if (!profile.is_active) redirect("/auth/signout?reason=deactivated")

  return {
    id: claims.sub,
    email: typeof claims.email === "string" ? claims.email : "",
    username: profile.username,
    role: profile.role,
    timezone: profile.timezone,
  }
})

/**
 * The signed-in, onboarded user. Redirects to /login without a session and
 * to /onboarding until the user has picked a username. The user menu (on
 * every app page) calls it, so no app page is usable without a username.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser> => {
  const user = await getSessionUser()
  if (user.username === null) redirect("/onboarding")
  return { ...user, username: user.username }
})

/** Like getCurrentUser, but 404s for anyone who isn't an active admin. */
export async function requireAdmin(): Promise<CurrentUser> {
  const user = await getCurrentUser()
  if (user.role !== "admin") notFound()
  return user
}

/** Name to show in the UI. The email fallback is only a safety net. */
export function displayName(user: Pick<SessionUser, "username" | "email">) {
  return user.username ?? user.email
}
