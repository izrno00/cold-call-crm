"use server"

import { refresh } from "next/cache"

import type { ActionResult } from "@/lib/action-result"
import { authConfirmUrl } from "@/lib/app-url"
import { getCurrentUser } from "@/lib/auth"
import { authErrorMessage } from "@/lib/auth-errors"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { createStatelessClient } from "@/lib/supabase/stateless"

import { inviteSchema, type InviteInput } from "./schemas"

const NOT_ALLOWED = { ok: false, error: "Only the admin can manage invites." } as const

/**
 * Admin check for these actions. The admin client below bypasses RLS, so
 * this check (not just the page's layout) must pass before using it. Reads
 * and writes to `invites` itself go through the user's client, where RLS
 * enforces the same rule again.
 */
async function isAdmin() {
  const user = await getCurrentUser()
  return user.role === "admin"
}

async function loadPendingInvite(id: string) {
  const supabase = await createClient()
  const { data } = await supabase
    .from("invites")
    .select("id, email, status, user_id")
    .eq("id", id)
    .maybeSingle()
  return data?.status === "pending" ? data : null
}

/** Whether the invitee already picked a username (finished onboarding). */
async function hasOnboarded(userId: string | null) {
  if (!userId) return false
  const supabase = await createClient()
  const { data } = await supabase
    .from("profiles")
    .select("username")
    .eq("id", userId)
    .maybeSingle()
  return Boolean(data?.username)
}

export async function sendInvite(input: InviteInput): Promise<ActionResult> {
  if (!(await isAdmin())) return NOT_ALLOWED
  const parsed = inviteSchema.safeParse(input)
  if (!parsed.success)
    return { ok: false, error: "Enter a valid email.", field: "email" }
  const { email } = parsed.data

  const supabase = await createClient()
  const { data: pending } = await supabase
    .from("invites")
    .select("id")
    .eq("email", email)
    .eq("status", "pending")
    .maybeSingle()
  if (pending) {
    return {
      ok: false,
      error: "This email already has a pending invite. Use Resend instead.",
      field: "email",
    }
  }

  // Creates the auth user (and its profile, via the trigger) and sends the
  // email. A confirmed account with this email fails with email_exists.
  const { data, error } = await createAdminClient().auth.admin.inviteUserByEmail(
    email,
    { redirectTo: authConfirmUrl() }
  )
  if (error) {
    console.warn("[sendInvite]", error.code ?? error.status)
    return {
      ok: false,
      error: authErrorMessage(error, "Couldn't send the invite. Try again."),
      field: error.code === "email_exists" ? "email" : undefined,
    }
  }

  const { error: insertError } = await supabase
    .from("invites")
    .insert({ email, user_id: data.user.id })
  if (insertError) {
    console.error("[sendInvite] insert", insertError.code)
    return {
      ok: false,
      error: "The email went out, but the invite wasn't saved. Refresh the page.",
    }
  }

  refresh()
  return { ok: true }
}

/**
 * Sends a fresh 24-hour link. Supabase re-sends an invite while the user is
 * unconfirmed. If the invitee already opened the link (confirmed) but didn't
 * finish onboarding, Supabase refuses a second invite; a reset link lands on
 * the same onboarding page instead (see /reset-password).
 */
export async function resendInvite(id: string): Promise<ActionResult> {
  if (!(await isAdmin())) return NOT_ALLOWED
  const invite = await loadPendingInvite(id)
  if (!invite) return { ok: false, error: "This invite is no longer pending." }

  const { data, error } = await createAdminClient().auth.admin.inviteUserByEmail(
    invite.email,
    { redirectTo: authConfirmUrl() }
  )
  let userId = data.user?.id ?? invite.user_id

  if (error?.code === "email_exists") {
    if (await hasOnboarded(invite.user_id))
      return { ok: false, error: "This person already finished signing up." }
    const { error: resetError } =
      await createStatelessClient().auth.resetPasswordForEmail(invite.email, {
        redirectTo: authConfirmUrl(),
      })
    if (resetError) {
      console.warn("[resendInvite] reset", resetError.code ?? resetError.status)
      return {
        ok: false,
        error: authErrorMessage(resetError, "Couldn't resend the invite. Try again."),
      }
    }
    userId = invite.user_id
  } else if (error) {
    console.warn("[resendInvite]", error.code ?? error.status)
    return {
      ok: false,
      error: authErrorMessage(error, "Couldn't resend the invite. Try again."),
    }
  }

  const supabase = await createClient()
  await supabase
    .from("invites")
    .update({ last_sent_at: new Date().toISOString(), user_id: userId })
    .eq("id", invite.id)

  refresh()
  return { ok: true }
}

/**
 * Deletes the account the invite created (only if onboarding isn't finished),
 * so the link stops working, then marks the invite revoked.
 */
export async function revokeInvite(id: string): Promise<ActionResult> {
  if (!(await isAdmin())) return NOT_ALLOWED
  const invite = await loadPendingInvite(id)
  if (!invite) return { ok: false, error: "This invite is no longer pending." }

  if (invite.user_id) {
    if (await hasOnboarded(invite.user_id)) {
      return {
        ok: false,
        error: "This person already finished signing up, so it can't be revoked.",
      }
    }
    const { error } = await createAdminClient().auth.admin.deleteUser(
      invite.user_id
    )
    if (error && error.status !== 404) {
      console.error("[revokeInvite] deleteUser", error.code ?? error.status)
      return { ok: false, error: "Couldn't revoke the invite. Try again." }
    }
  }

  // Deleting the user cascades to the profile and sets invites.user_id null.
  const supabase = await createClient()
  const { error: updateError } = await supabase
    .from("invites")
    .update({ status: "revoked", revoked_at: new Date().toISOString() })
    .eq("id", invite.id)
    .eq("status", "pending")
  if (updateError) {
    console.error("[revokeInvite] update", updateError.code)
    return { ok: false, error: "Couldn't revoke the invite. Try again." }
  }

  refresh()
  return { ok: true }
}
