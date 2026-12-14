"use server"

import { refresh } from "next/cache"
import { z } from "zod"

import { MAX_SELECTED_LEADS } from "@/features/leads/schemas"
import type { ActionResult } from "@/lib/action-result"
import { getCurrentUser } from "@/lib/auth"
import { createClient } from "@/lib/supabase/server"
import { endedText, type Receiver, type SendPreview } from "@/lib/transfers/summary"

import { getTransferState, listReceivers } from "./queries"
import {
  acceptFormSchema,
  acceptResultSchema,
  sendFormSchema,
  sendPreviewSchema,
  sendResultSchema,
  sendTargetSchema,
  type AcceptFormValues,
  type SendFormValues,
  type SendTarget,
} from "./schemas"

const COUNT_ERROR = `Select between 1 and ${MAX_SELECTED_LEADS.toLocaleString("en-GB")} leads to send.`

/** The one argument of `send_preview` and `send_leads` that says what is sent. */
function targetArgs(target: SendTarget) {
  return "listId" in target ? { p_list_id: target.listId } : { p_lead_ids: target.leadIds }
}

export type SendOptions = {
  receivers: Receiver[]
  preview: SendPreview
  senderIsAdmin: boolean
}

/** What the Send dialog needs: who can get the leads, and what would be sent. */
export async function getSendOptions(target: SendTarget): Promise<ActionResult<SendOptions>> {
  const user = await getCurrentUser()
  const parsed = sendTargetSchema.safeParse(target)
  if (!parsed.success) return { ok: false, error: COUNT_ERROR }

  const loadError = "Couldn't load the details. Try again."
  try {
    const supabase = await createClient()
    const [receivers, { data, error }] = await Promise.all([
      listReceivers(user.id),
      supabase.rpc("send_preview", targetArgs(parsed.data)),
    ])
    if (error) {
      console.error("[getSendOptions]", error.code)
      return {
        ok: false,
        error: error.code === "P0002" ? "This list no longer exists." : loadError,
      }
    }
    return {
      ok: true,
      data: { receivers, preview: sendPreviewSchema.parse(data), senderIsAdmin: user.role === "admin" },
    }
  } catch (error) {
    console.error("[getSendOptions]", error)
    return { ok: false, error: loadError }
  }
}

/**
 * Sends a whole list or selected leads (`send_leads`). Sold leads and leads that
 * are already being sent stay out of it, so the result says how many went.
 */
export async function sendLeads(
  target: SendTarget,
  input: SendFormValues,
): Promise<ActionResult<{ leadCount: number }>> {
  await getCurrentUser()
  const what = sendTargetSchema.safeParse(target)
  if (!what.success) return { ok: false, error: COUNT_ERROR }
  const form = sendFormSchema.safeParse(input)
  if (!form.success) {
    const [issue] = form.error.issues
    return { ok: false, error: issue.message, field: String(issue.path[0]) }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc("send_leads", {
    p_to_user: form.data.toUser,
    p_note: form.data.note,
    ...targetArgs(what.data),
  })
  if (error) {
    console.error("[sendLeads]", error.code)
    switch (error.code) {
      case "P0002":
        if (error.message.includes("User")) {
          return {
            ok: false,
            error: "This user can't get leads any more. Choose someone else.",
            field: "toUser",
          }
        }
        return { ok: false, error: "This list no longer exists." }
      case "55000":
        // The page is out of date: show what changed behind the dialog.
        refresh()
        return {
          ok: false,
          error: "None of these leads can be sent now. They are sold, already being sent, or gone.",
        }
      // The function words these itself ("You can't send leads to yourself").
      case "22023":
        return { ok: false, error: `${error.message}.` }
      default:
        return { ok: false, error: "Couldn't send the leads. Try again." }
    }
  }

  refresh()
  const result = sendResultSchema.safeParse(data)
  if (!result.success) {
    console.error("[sendLeads] unexpected result")
    return { ok: false, error: "The leads may have been sent. Reload the page to check." }
  }
  return { ok: true, data: { leadCount: result.data.lead_count } }
}

const GONE_ERROR = "This transfer no longer exists."

/**
 * The message for a transfer that ended while the page was open. It also
 * reloads the page, so the card or label goes away.
 */
async function endedError(id: string, userId: string, viewer: "sender" | "receiver") {
  refresh()
  try {
    const state = await getTransferState(id, userId)
    if (state && state.status !== "pending") {
      return { ok: false as const, error: endedText(viewer, state.status, state.username) }
    }
  } catch (error) {
    console.error("[endedError]", error)
  }
  return { ok: false as const, error: GONE_ERROR }
}

/**
 * Accepts a transfer (`respond_transfer`): into a new list, or for selected
 * leads into one of the user's own. Returns the list the leads are in now.
 */
export async function acceptTransfer(
  id: string,
  input: AcceptFormValues,
): Promise<ActionResult<{ listId: string; leadCount: number }>> {
  const user = await getCurrentUser()
  if (!z.uuid().safeParse(id).success) return { ok: false, error: GONE_ERROR }
  const form = acceptFormSchema.safeParse(input)
  if (!form.success) return { ok: false, error: form.error.issues[0].message, field: "listId" }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc("respond_transfer", {
    p_transfer_id: id,
    p_accept: true,
    ...(form.data.mode === "existing" && { p_target_list_id: form.data.listId }),
  })
  if (error) {
    console.error("[acceptTransfer]", error.code)
    if (error.code === "P0002" && error.message.includes("List")) {
      refresh()
      return { ok: false, error: "This list no longer exists. Choose another one.", field: "listId" }
    }
    if (error.code === "55000" || error.code === "P0002") {
      return endedError(id, user.id, "receiver")
    }
    return { ok: false, error: "Couldn't accept the leads. Try again." }
  }

  refresh()
  const result = acceptResultSchema.safeParse(data)
  if (!result.success) {
    console.error("[acceptTransfer] unexpected result")
    return { ok: false, error: "The leads may have been added. Reload the page to check." }
  }
  const { list_id, lead_count } = result.data
  if (!list_id) {
    return { ok: false, error: "These leads were deleted meanwhile, so there is nothing to accept." }
  }
  return { ok: true, data: { listId: list_id, leadCount: lead_count } }
}

/** Declines a transfer: its leads are unlocked and stay with the sender. */
export async function declineTransfer(id: string): Promise<ActionResult> {
  const user = await getCurrentUser()
  if (!z.uuid().safeParse(id).success) return { ok: false, error: GONE_ERROR }

  const supabase = await createClient()
  const { error } = await supabase.rpc("respond_transfer", { p_transfer_id: id, p_accept: false })
  if (error) {
    console.error("[declineTransfer]", error.code)
    if (error.code === "55000" || error.code === "P0002") {
      return endedError(id, user.id, "receiver")
    }
    return { ok: false, error: "Couldn't decline the leads. Try again." }
  }
  refresh()
  return { ok: true }
}

/** The sender takes back a transfer that nobody answered yet (`cancel_transfer`). */
export async function cancelTransfer(id: string): Promise<ActionResult> {
  const user = await getCurrentUser()
  if (!z.uuid().safeParse(id).success) return { ok: false, error: GONE_ERROR }

  const supabase = await createClient()
  const { error } = await supabase.rpc("cancel_transfer", { p_transfer_id: id })
  if (error) {
    console.error("[cancelTransfer]", error.code)
    if (error.code === "55000" || error.code === "P0002") {
      return endedError(id, user.id, "sender")
    }
    return { ok: false, error: "Couldn't cancel the transfer. Try again." }
  }
  refresh()
  return { ok: true }
}
