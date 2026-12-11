import { redirect } from "next/navigation"

import { createClient } from "@/lib/supabase/server"

/**
 * Clears a session whose account no longer exists or is inactive (see
 * getSessionUser in lib/auth.ts). Pages can't write cookies, so they
 * redirect here. Only this device is signed out.
 */
export async function GET() {
  const supabase = await createClient()
  await supabase.auth.signOut({ scope: "local" })
  redirect("/login")
}
