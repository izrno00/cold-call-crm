"use server"

import { refresh } from "next/cache"

import type { ActionResult } from "@/lib/action-result"
import { authConfirmUrl } from "@/lib/app-url"
import { getCurrentUser } from "@/lib/auth"
import { authErrorMessage } from "@/lib/auth-errors"
import { createClient } from "@/lib/supabase/server"
import { createStatelessClient } from "@/lib/supabase/stateless"
import { isValidTimezone } from "@/lib/timezones"

import {
  emailFormSchema,
  passwordFormSchema,
  preferenceSchema,
  usernameFormSchema,
  type EmailFormInput,
  type PasswordFormInput,
  type PreferenceInput,
  type UsernameFormInput,
} from "./schemas"

export async function updateUsername(
  input: UsernameFormInput
): Promise<ActionResult> {
  const user = await getCurrentUser()
  const parsed = usernameFormSchema.safeParse(input)
  if (!parsed.success)
    return { ok: false, error: "Check the username.", field: "username" }
  if (parsed.data.username === user.username) return { ok: true }

  const supabase = await createClient()
  const { error } = await supabase
    .from("profiles")
    .update({ username: parsed.data.username })
    .eq("id", user.id)
  if (error) {
    if (error.code === "23505")
      return { ok: false, error: "That username is taken.", field: "username" }
    console.error("[updateUsername]", error.code)
    return { ok: false, error: "Couldn't save the username. Try again." }
  }

  refresh() // the user menu shows the username
  return { ok: true }
}

/**
 * Starts an email change. Supabase emails the NEW address ("Secure email
 * change" is off); the old email keeps working until the link is opened.
 */
export async function changeEmail(
  input: EmailFormInput
): Promise<ActionResult> {
  await getCurrentUser()
  const parsed = emailFormSchema.safeParse(input)
  if (!parsed.success)
    return { ok: false, error: "Enter a valid email.", field: "email" }

  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (data.user?.email?.toLowerCase() === parsed.data.email)
    return { ok: false, error: "That's already your email.", field: "email" }

  const { error } = await supabase.auth.updateUser(
    { email: parsed.data.email },
    { emailRedirectTo: authConfirmUrl() }
  )
  if (error) {
    console.warn("[changeEmail]", error.code ?? error.status)
    return {
      ok: false,
      error: authErrorMessage(error, "Couldn't start the email change. Try again."),
      field: error.code === "email_exists" ? "email" : undefined,
    }
  }

  refresh() // shows "Waiting for confirmation"
  return { ok: true }
}

/**
 * Checks the current password on a throwaway client (so the real session is
 * untouched), sets the new one and signs out every other session.
 */
export async function changePassword(
  input: PasswordFormInput
): Promise<ActionResult> {
  await getCurrentUser()
  const parsed = passwordFormSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Check the password fields." }

  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  const email = data.user?.email
  if (!email) return { ok: false, error: "Couldn't verify your account. Sign in again." }

  const checker = createStatelessClient()
  const { error: checkError } = await checker.auth.signInWithPassword({
    email,
    password: parsed.data.current,
  })
  if (checkError) {
    if (checkError.status === 429)
      return { ok: false, error: authErrorMessage(checkError, "") }
    return { ok: false, error: "Current password is wrong.", field: "current" }
  }
  // End the throwaway session right away (this session only).
  await checker.auth.signOut({ scope: "local" })

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  })
  if (error) {
    return {
      ok: false,
      error: authErrorMessage(error, "Couldn't update the password. Try again."),
      field: error.code === "same_password" ? "password" : undefined,
    }
  }
  await supabase.auth.signOut({ scope: "others" })
  return { ok: true }
}

/** Saves one preference. RLS + column grants limit it to the user's row. */
export async function updatePreference(
  input: PreferenceInput
): Promise<ActionResult> {
  const user = await getCurrentUser()
  const parsed = preferenceSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Invalid setting." }
  // Same list the picker shows; the database trigger checks it again.
  if ("timezone" in parsed.data && !isValidTimezone(parsed.data.timezone))
    return { ok: false, error: "Unknown timezone." }

  const supabase = await createClient()
  const { error } = await supabase
    .from("profiles")
    .update(parsed.data)
    .eq("id", user.id)
  if (error) {
    console.error("[updatePreference]", error.code)
    return { ok: false, error: "Couldn't save. Try again." }
  }
  return { ok: true }
}
