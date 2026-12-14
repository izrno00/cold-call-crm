import type { EmailOtpType } from "@supabase/supabase-js"
import { redirect } from "next/navigation"
import type { NextRequest } from "next/server"

import { DEACTIVATED_LOGIN_PATH } from "@/lib/auth-errors"
import { createClient } from "@/lib/supabase/server"

/**
 * Landing route for Supabase email links (see supabase/templates). Verifies
 * the one-time token hash, which signs the user in, then sends them on by
 * link type. The destination is fixed per type, so the link carries no
 * redirect target that could be tampered with.
 */
const DESTINATION = {
  invite: "/onboarding",
  recovery: "/reset-password",
  email_change: "/settings?toast=email_updated",
} as const satisfies Partial<Record<EmailOtpType, string>>

type ConfirmType = keyof typeof DESTINATION

function isConfirmType(value: string | null): value is ConfirmType {
  return value !== null && Object.hasOwn(DESTINATION, value)
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  const tokenHash = searchParams.get("token_hash")
  const type = searchParams.get("type")

  const supabase = await createClient()

  if (tokenHash && isConfirmType(type)) {
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    })
    if (!error) redirect(DESTINATION[type])
    console.warn("[auth/confirm] verifyOtp failed:", error.code ?? error.message)
    // Only someone with the email gets here, so it reveals nothing.
    if (error.code === "user_banned") redirect(DEACTIVATED_LOGIN_PATH)
  }

  // Expired, used or malformed link. Signed-in users would be bounced off
  // /login by the proxy, so tell them on the dashboard instead.
  const { data } = await supabase.auth.getClaims()
  redirect(
    data?.claims?.sub
      ? "/dashboard?toast=link_invalid"
      : "/login?error=link_invalid"
  )
}
