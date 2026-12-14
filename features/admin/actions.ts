"use server"

import { refresh } from "next/cache"
import { z } from "zod"

import type { ActionResult } from "@/lib/action-result"
import { getCurrentUser } from "@/lib/auth"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"

import {
  auditSettingsSchema,
  leadsActionSchema,
  type AuditSettingsInput,
  type LeadsAction,
} from "./schemas"

const NOT_ALLOWED = { ok: false, error: "Only the admin can change a user's settings." } as const
const USER_GONE = { ok: false, error: "This user no longer exists." } as const
const SAVE_ERROR = { ok: false, error: "Couldn't save. Try again." } as const

/** The database functions check this again. */
async function isAdmin() {
  const user = await getCurrentUser()
  return user.role === "admin"
}

/** Saves a user's audits per day and whether they may use the ranking check (PRD §9.6). */
export async function updateAuditSettings(
  userId: string,
  input: AuditSettingsInput,
): Promise<ActionResult> {
  if (!(await isAdmin())) return NOT_ALLOWED
  const parsed = auditSettingsSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  if (!z.uuid().safeParse(userId).success) return SAVE_ERROR

  const supabase = await createClient()
  const { error } = await supabase.rpc("admin_update_user_settings", {
    p_user: userId,
    p_audit_daily_limit: parsed.data.dailyLimit,
    p_ranking_allowed: parsed.data.rankingAllowed,
  })
  if (error) {
    console.error("[updateAuditSettings]", error.code)
    if (error.code === "42501") return NOT_ALLOWED
    if (error.code === "P0002") return USER_GONE
    return SAVE_ERROR
  }

  refresh()
  return { ok: true }
}

/** Long enough to be for good (100 years). Supabase has no ban without an end. */
const BAN_FOREVER = "876000h"
const LOGIN_BLOCK_ERROR = { ok: false, error: "Couldn't block the login. Try again." } as const
const REACTIVATE_ERROR = { ok: false, error: "Couldn't reactivate the user. Try again." } as const

/**
 * Blocks a login, or lifts the block (`"none"`). It goes past RLS, so the caller
 * has to check the admin and the user first. False if it failed.
 */
async function setLoginBan(userId: string, duration: typeof BAN_FOREVER | "none"): Promise<boolean> {
  try {
    const { error } = await createAdminClient().auth.admin.updateUserById(userId, {
      ban_duration: duration,
    })
    if (error) console.error("[setLoginBan]", error.code ?? error.status)
    return !error
  } catch (error) {
    console.error("[setLoginBan]", error instanceof Error ? error.message : "failed")
    return false
  }
}

/** Whether this is a caller whose account is deactivated. */
async function isDeactivatedCaller(userId: string): Promise<boolean> {
  if (!z.uuid().safeParse(userId).success) return false
  const supabase = await createClient()
  const { data } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", userId)
    .maybeSingle()
  return data?.role === "caller" && !data.is_active
}

/**
 * Deactivates a caller (PRD §5): their leads move to the admin or are deleted,
 * and the login is blocked. If only the block fails, `loginBlocked` is false: the
 * user is still kept out by `is_active`, and `blockLogin` tries it again.
 */
export async function deactivateUser(
  userId: string,
  leadsAction: LeadsAction,
): Promise<ActionResult<{ loginBlocked: boolean }>> {
  if (!(await isAdmin())) return NOT_ALLOWED
  const failed = { ok: false, error: "Couldn't deactivate the user. Try again." } as const
  const action = leadsActionSchema.safeParse(leadsAction)
  if (!action.success || !z.uuid().safeParse(userId).success) return failed

  const supabase = await createClient()
  const { error } = await supabase.rpc("deactivate_user", {
    p_user: userId,
    p_leads_action: action.data,
  })
  if (error) {
    console.error("[deactivateUser]", error.code)
    if (error.code === "42501") return NOT_ALLOWED
    if (error.code === "P0002") return USER_GONE
    if (error.code === "55000") {
      refresh()
      return { ok: false, error: "This user is already deactivated." }
    }
    return failed
  }

  const loginBlocked = await setLoginBan(userId, BAN_FOREVER)
  refresh()
  return { ok: true, data: { loginBlocked } }
}

/** Blocks the login of a user who is already deactivated, after the block failed. */
export async function blockLogin(userId: string): Promise<ActionResult> {
  if (!(await isAdmin())) return NOT_ALLOWED
  if (!(await isDeactivatedCaller(userId))) return LOGIN_BLOCK_ERROR
  return (await setLoginBan(userId, BAN_FOREVER)) ? { ok: true } : LOGIN_BLOCK_ERROR
}

/**
 * Lets a deactivated user sign in again, without their old leads. The block goes
 * first: if the second step fails, the user is still inactive and the admin can try again.
 */
export async function reactivateUser(userId: string): Promise<ActionResult> {
  if (!(await isAdmin())) return NOT_ALLOWED
  if (!(await isDeactivatedCaller(userId))) {
    refresh()
    return { ok: false, error: "This user isn't deactivated." }
  }
  if (!(await setLoginBan(userId, "none"))) return REACTIVATE_ERROR

  const supabase = await createClient()
  const { error } = await supabase.rpc("reactivate_user", { p_user: userId })
  if (error) {
    console.error("[reactivateUser]", error.code)
    return error.code === "42501" ? NOT_ALLOWED : REACTIVATE_ERROR
  }
  refresh()
  return { ok: true }
}
