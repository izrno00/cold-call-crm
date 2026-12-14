import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"

import { DEACTIVATED_LOGIN_PATH } from "../auth-errors"
import type { Database } from "./database.types"
import { supabasePublishableKey, supabaseUrl } from "./env"

/** Paths reachable without a session (/auth = email links and sign-out). */
const PUBLIC_PATHS = ["/login", "/forgot-password", "/auth"]

/**
 * Signed-in users are sent from these to the dashboard. /onboarding and
 * /reset-password need a session but are NOT in this list: invite and reset
 * links sign the user in first, then land there.
 */
const SIGNED_OUT_ONLY_PATHS = ["/login", "/forgot-password"]

function matches(paths: string[], pathname: string) {
  return paths.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  )
}

/**
 * Refreshes the Supabase session cookie and does optimistic auth redirects.
 * Pages and actions still verify the user themselves (see lib/auth.ts).
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient<Database>(
    supabaseUrl(),
    supabasePublishableKey(),
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
          Object.entries(headers).forEach(([key, value]) =>
            response.headers.set(key, value)
          )
        },
      },
    }
  )

  // Don't run code between createServerClient and getClaims(): it refreshes
  // the session if needed and validates the JWT.
  const { data, error } = await supabase.auth.getClaims()
  const signedIn = Boolean(data?.claims?.sub)
  const { pathname, search } = request.nextUrl

  // A deactivated user's session can't be refreshed once its token expires.
  if (error?.code === "user_banned" && !matches(PUBLIC_PATHS, pathname)) {
    return redirectWithCookies(new URL(DEACTIVATED_LOGIN_PATH, request.nextUrl), response)
  }

  if (!signedIn && !matches(PUBLIC_PATHS, pathname)) {
    const url = request.nextUrl.clone()
    url.pathname = "/login"
    url.search = ""
    if (pathname !== "/") url.searchParams.set("next", `${pathname}${search}`)
    return redirectWithCookies(url, response)
  }

  if (signedIn && matches(SIGNED_OUT_ONLY_PATHS, pathname)) {
    const url = request.nextUrl.clone()
    url.pathname = "/dashboard"
    url.search = ""
    return redirectWithCookies(url, response)
  }

  return response
}

/** Redirect while keeping any refreshed auth cookies and cache headers. */
function redirectWithCookies(url: URL, from: NextResponse) {
  const redirect = NextResponse.redirect(url)
  from.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie))
  from.headers.forEach((value, key) => {
    if (key.toLowerCase() !== "location") redirect.headers.set(key, value)
  })
  return redirect
}
