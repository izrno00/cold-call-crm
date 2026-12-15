"use server"

import { redirect } from "next/navigation"

import type { ActionResult } from "@/lib/action-result"
import { authConfirmUrl } from "@/lib/app-url"
import {
  ACCOUNT_DEACTIVATED,
  DEACTIVATED_LOGIN_PATH,
  authErrorMessage,
} from "@/lib/auth-errors"
import { getSessionUser } from "@/lib/auth"
import { EMAIL_LINK_DESTINATION, linkInvalidPath } from "@/lib/email-link"
import { safeNextPath } from "@/lib/safe-next-path"
import { createClient } from "@/lib/supabase/server"
import { createStatelessClient } from "@/lib/supabase/stateless"

import {
  emailLinkSchema,
  forgotPasswordSchema,
  loginSchema,
  newPasswordSchema,
  onboardingSchema,
  type ForgotPasswordInput,
  type LoginInput,
  type NewPasswordInput,
  type OnboardingInput,
} from "./schemas"

export async function signIn(
  input: LoginInput,
  next?: string
): Promise<ActionResult> {
  const parsed = loginSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Check the email and password." }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data)
  if (error) {
    if (error.status === 429) return { ok: false, error: authErrorMessage(error, "") }
    if (error.code === "user_banned") return { ok: false, error: ACCOUNT_DEACTIVATED }
    // Don't reveal whether the email exists.
    return { ok: false, error: "Wrong email or password." }
  }

  // Deactivated, but the ban on the login failed (see deactivateUser).
  const { data: profile } = await supabase
    .from("profiles")
    .select("is_active")
    .eq("id", data.user.id)
    .maybeSingle()
  if (profile && !profile.is_active) {
    await supabase.auth.signOut({ scope: "local" })
    return { ok: false, error: ACCOUNT_DEACTIVATED }
  }

  redirect(safeNextPath(next))
}

/**
 * The Continue button on /auth/confirm. Verifies the one-time token hash,
 * which signs the user in, then sends them on by link type. Opening the page
 * changes nothing; only this POST uses the token up.
 */
export async function confirmEmailLink(formData: FormData): Promise<void> {
  const parsed = emailLinkSchema.safeParse({
    tokenHash: formData.get("token_hash"),
    type: formData.get("type"),
  })

  const supabase = await createClient()

  if (parsed.success) {
    const { tokenHash, type } = parsed.data
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    })
    if (!error) redirect(EMAIL_LINK_DESTINATION[type])
    console.warn("[confirmEmailLink] verifyOtp failed:", error.code ?? error.message)
    // Only someone with the email gets here, so it reveals nothing.
    if (error.code === "user_banned") redirect(DEACTIVATED_LOGIN_PATH)
  }

  const { data } = await supabase.auth.getClaims()
  redirect(linkInvalidPath(Boolean(data?.claims?.sub)))
}

export async function signOut(): Promise<void> {
  const supabase = await createClient()
  await supabase.auth.signOut({ scope: "local" })
  redirect("/login")
}

/**
 * Always reports success, so the page never reveals whether an email has an
 * account. Only rate limits are shown (they say nothing about the account).
 */
export async function requestPasswordReset(
  input: ForgotPasswordInput
): Promise<ActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Enter a valid email." }

  // Stateless client: no PKCE verifier cookie, the link works in any browser.
  const supabase = createStatelessClient()
  const { error } = await supabase.auth.resetPasswordForEmail(
    parsed.data.email,
    { redirectTo: authConfirmUrl() }
  )
  if (error) {
    console.warn("[requestPasswordReset]", error.code ?? error.status)
    if (error.status === 429)
      return { ok: false, error: authErrorMessage(error, "") }
  }
  return { ok: true }
}

/** Sets a new password after a reset link signed the user in. */
export async function resetPassword(
  input: NewPasswordInput
): Promise<ActionResult> {
  await getSessionUser()
  const parsed = newPasswordSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Check the password fields." }

  const supabase = await createClient()
  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  })
  if (error) {
    return {
      ok: false,
      error: authErrorMessage(error, "Couldn't update the password. Try again."),
    }
  }
  // Anyone else signed in with the old password is signed out.
  await supabase.auth.signOut({ scope: "others" })

  redirect("/dashboard?toast=password_updated")
}

/**
 * Invite landing: sets the password, then the username. In that order, so a
 * failure never leaves a user with a username (past the onboarding gate) but
 * no password they know.
 */
export async function completeOnboarding(
  input: OnboardingInput
): Promise<ActionResult> {
  const user = await getSessionUser()
  if (user.username !== null) redirect("/dashboard")

  const parsed = onboardingSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Check the fields above." }

  const supabase = await createClient()
  const { error: passwordError } = await supabase.auth.updateUser({
    password: parsed.data.password,
  })
  if (passwordError && passwordError.code !== "same_password") {
    return {
      ok: false,
      error: authErrorMessage(passwordError, "Couldn't save the password. Try again."),
    }
  }

  // RLS + column grant: users may set only their own username. The
  // on_profile_onboarded trigger marks the invite accepted.
  const { error: usernameError } = await supabase
    .from("profiles")
    .update({ username: parsed.data.username })
    .eq("id", user.id)
  if (usernameError) {
    if (usernameError.code === "23505")
      return { ok: false, error: "That username is taken.", field: "username" }
    console.error("[completeOnboarding] username", usernameError.code)
    return { ok: false, error: "Couldn't save the username. Try again." }
  }

  redirect("/dashboard?toast=welcome")
}
