"use server"

import { z } from "zod"

import type { ActionResult } from "@/lib/action-result"
import { getCurrentUser } from "@/lib/auth"
import { createClient } from "@/lib/supabase/server"

const ERROR = "Couldn't mark it as read. Try again."

/** Marks one of the user's notifications as read. One that is gone already is fine. */
export async function markRead(id: string): Promise<ActionResult> {
  const user = await getCurrentUser()
  const parsed = z.uuid().safeParse(id)
  if (!parsed.success) return { ok: false, error: ERROR }

  const supabase = await createClient()
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", parsed.data)
    .eq("user_id", user.id)
    .is("read_at", null)
  if (error) {
    console.error("[markRead]", error.code)
    return { ok: false, error: ERROR }
  }
  return { ok: true }
}

/** Marks all of the user's notifications as read, also those that aren't loaded. */
export async function markAllRead(): Promise<ActionResult> {
  const user = await getCurrentUser()
  const supabase = await createClient()
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .is("read_at", null)
  if (error) {
    console.error("[markAllRead]", error.code)
    return { ok: false, error: "Couldn't mark them as read. Try again." }
  }
  return { ok: true }
}
