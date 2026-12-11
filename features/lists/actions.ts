"use server"

import { refresh } from "next/cache"

import type { ActionResult } from "@/lib/action-result"
import { getCurrentUser } from "@/lib/auth"
import type { LeadStatus } from "@/lib/status"
import { createClient } from "@/lib/supabase/server"

import {
  ACTIVE_DELETE_STATUSES,
  listNameSchema,
  mergeListsSchema,
  type ListNameInput,
  type MergeListsInput,
} from "./schemas"

const NAME_ERROR = "Enter a name of 1–100 characters."

export async function createList(
  input: ListNameInput
): Promise<ActionResult<{ id: string }>> {
  const user = await getCurrentUser()
  const parsed = listNameSchema.safeParse(input)
  if (!parsed.success)
    return { ok: false, error: NAME_ERROR, field: "name" }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from("lists")
    .insert({ name: parsed.data.name, owner_id: user.id, source: "manual" })
    .select("id")
    .single()
  if (error) {
    console.error("[createList]", error.code)
    return { ok: false, error: "Couldn't create the list. Try again." }
  }

  refresh()
  return { ok: true, data: { id: data.id } }
}

export async function renameList(
  id: string,
  input: ListNameInput
): Promise<ActionResult> {
  await getCurrentUser()
  const parsed = listNameSchema.safeParse(input)
  if (!parsed.success)
    return { ok: false, error: NAME_ERROR, field: "name" }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from("lists")
    .update({ name: parsed.data.name })
    .eq("id", id)
    .select("id")
  if (error) {
    console.error("[renameList]", error.code)
    return { ok: false, error: "Couldn't rename the list. Try again." }
  }
  if (data.length === 0) return { ok: false, error: "This list no longer exists." }

  refresh()
  return { ok: true }
}

export type DeleteSummary = {
  leadCount: number
  /** Only statuses that have leads, in dropdown order. */
  active: { status: LeadStatus; count: number }[]
}

/** What deleting a list would remove, for the confirmation dialog. */
export async function getListDeleteSummary(
  id: string
): Promise<ActionResult<DeleteSummary>> {
  await getCurrentUser()
  const supabase = await createClient()

  const { count, error } = await supabase
    .from("leads")
    .select("id", { count: "exact", head: true })
    .eq("list_id", id)
  if (error) return { ok: false, error: "Couldn't load the list details." }

  // Only leads in an active status are fetched, so this stays small.
  const { data: active, error: activeError } = await supabase
    .from("leads")
    .select("status")
    .eq("list_id", id)
    .in("status", [...ACTIVE_DELETE_STATUSES])
  if (activeError) return { ok: false, error: "Couldn't load the list details." }

  const counts = new Map<LeadStatus, number>()
  for (const row of active) counts.set(row.status, (counts.get(row.status) ?? 0) + 1)

  return {
    ok: true,
    data: {
      leadCount: count ?? 0,
      active: ACTIVE_DELETE_STATUSES.filter((s) => counts.has(s)).map(
        (status) => ({ status, count: counts.get(status)! })
      ),
    },
  }
}

/** Deletes the list and its leads. Dials, sales and commissions stay. */
export async function deleteList(id: string): Promise<ActionResult> {
  await getCurrentUser()
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("lists")
    .delete()
    .eq("id", id)
    .select("id")
  if (error) {
    console.error("[deleteList]", error.code)
    return { ok: false, error: "Couldn't delete the list. Try again." }
  }
  // RLS hides a list that's gone and refuses one with leads in a pending transfer.
  if (data.length === 0) {
    return {
      ok: false,
      error:
        "This list can't be deleted. It may be gone already, or have leads in a pending transfer.",
    }
  }

  refresh()
  return { ok: true }
}

/**
 * Merges 2+ of the user's lists into a new one (`merge_lists`): the leads
 * and imports move, the old lists are deleted, "Sent by" labels are dropped.
 */
export async function mergeLists(
  input: MergeListsInput
): Promise<ActionResult<{ id: string }>> {
  await getCurrentUser()
  const parsed = mergeListsSchema.safeParse(input)
  if (!parsed.success) {
    const nameIssue = parsed.error.issues.some((i) => i.path[0] === "name")
    return nameIssue
      ? { ok: false, error: NAME_ERROR, field: "name" }
      : { ok: false, error: "Select at least 2 lists to merge." }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc("merge_lists", {
    p_list_ids: parsed.data.listIds,
    p_name: parsed.data.name,
  })
  if (error) {
    console.error("[mergeLists]", error.code)
    if (error.code === "42501")
      return { ok: false, error: "One of the lists no longer exists. Reload and try again." }
    if (error.code === "55000")
      return { ok: false, error: "A list has leads in a pending transfer, so it can't be merged." }
    return { ok: false, error: "Couldn't merge the lists. Try again." }
  }

  refresh()
  return { ok: true, data: { id: data } }
}
