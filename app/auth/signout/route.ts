import { redirect } from "next/navigation"
import type { NextRequest } from "next/server"

import { DEACTIVATED_LOGIN_PATH } from "@/lib/auth-errors"
import { createClient } from "@/lib/supabase/server"

/**
 * Clears a session whose account no longer exists or is deactivated (see
 * getSessionUser in lib/auth.ts). Pages can't write cookies, so they
 * redirect here. Only this device is signed out. With `?reason=deactivated`
 * the login page says why.
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  await supabase.auth.signOut({ scope: "local" })
  const deactivated = request.nextUrl.searchParams.get("reason") === "deactivated"
  redirect(deactivated ? DEACTIVATED_LOGIN_PATH : "/login")
}
