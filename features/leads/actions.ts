"use server"

import { refresh } from "next/cache"
import { z } from "zod"

import type { ActionResult } from "@/lib/action-result"
import { getCurrentUser } from "@/lib/auth"
import { buildExportCsv, exportFileName } from "@/lib/csv/export"
import {
  cleanContactField,
  cleanNotes,
  leadFromForm,
  type ContactField,
  type LeadFormValues,
} from "@/lib/leads/form"
import { pickDetails, type StatusPick } from "@/lib/leads/status-pick"
import { parseLeadView } from "@/lib/leads/view"
import { createClient } from "@/lib/supabase/server"
import { DEFAULT_TIMEZONE } from "@/lib/timezones"

import {
  getLeadsForExport,
  LEAD_ROW_SELECT,
  listMatchingLeads,
  toLeadRow,
  type LeadRow,
  type MatchingLead,
} from "./queries"
import {
  changeIdSchema,
  contactPatchSchema,
  leadFormSchema,
  leadIdsSchema,
  leadNotesSchema,
  leadScopeSchema,
  leadStatusPatchSchema,
  MAX_SELECTED_LEADS,
  setLeadStatusResultSchema,
  statusPickSchema,
  type LeadScope,
  type LeadStatusPatch,
  type SaveLeadOptions,
} from "./schemas"

/**
 * Every lead that matches the current view, for "Select all N matching
 * leads". `search` is the view as a query string (`leadViewSearch`).
 */
export async function getMatchingLeads(
  scope: LeadScope,
  search: string
): Promise<ActionResult<MatchingLead[]>> {
  const user = await getCurrentUser()
  const parsed = leadScopeSchema.safeParse(scope)
  if (!parsed.success || typeof search !== "string") {
    return { ok: false, error: "Couldn't select the leads. Try again." }
  }

  const view = parseLeadView(Object.fromEntries(new URLSearchParams(search)))
  try {
    const leads = await listMatchingLeads({
      ownerId: user.id,
      listId: parsed.data.listId,
      view,
    })
    return { ok: true, data: leads }
  } catch (error) {
    console.error("[getMatchingLeads]", error)
    return { ok: false, error: "Couldn't select the leads. Try again." }
  }
}

/** The selected leads as a CSV, in the same format as a list export. */
export async function exportLeads(
  ids: string[]
): Promise<ActionResult<{ fileName: string; csv: string }>> {
  const user = await getCurrentUser()
  const parsed = leadIdsSchema.safeParse(ids)
  if (!parsed.success) {
    return {
      ok: false,
      error: `Select between 1 and ${MAX_SELECTED_LEADS.toLocaleString("en-GB")} leads to export.`,
    }
  }

  try {
    const supabase = await createClient()
    const [lists, { data: profile }] = await Promise.all([
      getLeadsForExport(user.id, parsed.data),
      supabase.from("profiles").select("timezone").eq("id", user.id).maybeSingle(),
    ])
    if (lists.length === 0) {
      return { ok: false, error: "These leads no longer exist. Reload the page." }
    }
    const timeZone = profile?.timezone ?? DEFAULT_TIMEZONE
    return {
      ok: true,
      data: {
        fileName: exportFileName(lists.map((l) => l.name), new Date(), timeZone),
        csv: buildExportCsv(lists, timeZone),
      },
    }
  } catch (error) {
    console.error("[exportLeads]", error)
    return { ok: false, error: "Couldn't export the leads. Try again." }
  }
}

/** A lead with the same phone, somewhere in the team (`find_duplicates`). */
export type DuplicateMatch = { listName: string; username: string }

/** Add / Edit result: a failure may carry the lead it would duplicate. */
export type SaveLeadResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; field?: string; duplicate?: DuplicateMatch }

const SAVE_ERROR = "Couldn't save the lead. Try again."

/** Reads the form's first error, in the form's own order. */
function formError(error: z.ZodError): { error: string; field?: string } {
  const [issue] = error.issues
  const field = typeof issue?.path[0] === "string" ? issue.path[0] : undefined
  return { error: issue?.message ?? "Check the form and try again.", field }
}

/** The team's lead with this normalized phone, preferring the caller's own. */
async function findPhoneDuplicate(
  phoneNormalized: string,
): Promise<{ match: DuplicateMatch | null } | { failed: true }> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("find_duplicates", {
    p_place_ids: [],
    p_phones: [phoneNormalized],
  })
  if (error) {
    console.error("[find_duplicates]", error.code)
    return { failed: true }
  }
  const found = data.find((row) => row.kind === "phone")
  return {
    match: found ? { listName: found.list_name, username: found.owner_username } : null,
  }
}

function duplicateResult(match: DuplicateMatch): SaveLeadResult<never> {
  return {
    ok: false,
    error: `Already in ${match.listName} of ${match.username}.`,
    field: "phone",
    duplicate: match,
  }
}

/**
 * Adds a lead to one of the user's lists. A phone that exists in the team is
 * refused with the match, unless the user confirms (`allowDuplicate`).
 */
export async function addLead(
  listId: string,
  input: LeadFormValues,
  { allowDuplicate = false }: SaveLeadOptions = {},
): Promise<SaveLeadResult<{ id: string; phone: string | null }>> {
  const user = await getCurrentUser()
  const parsed = leadFormSchema({ phoneRequired: true }).safeParse(input)
  if (!parsed.success || !z.uuid().safeParse(listId).success) {
    return { ok: false, ...(parsed.success ? { error: SAVE_ERROR } : formError(parsed.error)) }
  }
  const form = leadFromForm(parsed.data, { phoneRequired: true })
  if (!form.ok) return { ok: false, error: SAVE_ERROR }
  const { columns } = form

  if (!allowDuplicate && columns.phone_normalized) {
    const duplicate = await findPhoneDuplicate(columns.phone_normalized)
    if ("failed" in duplicate) {
      return { ok: false, error: "Couldn't check for duplicates. Try again." }
    }
    if (duplicate.match) return duplicateResult(duplicate.match)
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from("leads")
    .insert({ ...columns, list_id: listId, owner_id: user.id })
    .select("id, phone")
    .single()
  if (error) {
    console.error("[addLead]", error.code)
    // RLS: the list isn't the user's, or it's gone.
    if (error.code === "42501") return { ok: false, error: "This list no longer exists." }
    return { ok: false, error: SAVE_ERROR }
  }

  refresh()
  return { ok: true, data }
}

/**
 * Saves the form's fields on a lead. Hours, rating and place id aren't in the
 * form, so they are never overwritten. The duplicate check runs only when the
 * phone changed.
 */
export async function updateLead(
  id: string,
  input: LeadFormValues,
  { allowDuplicate = false }: SaveLeadOptions = {},
): Promise<SaveLeadResult<LeadRow>> {
  await getCurrentUser()
  if (!z.uuid().safeParse(id).success) return { ok: false, error: SAVE_ERROR }

  const supabase = await createClient()
  const { data: current, error: readError } = await supabase
    .from("leads")
    .select("phone, phone_normalized")
    .eq("id", id)
    .maybeSingle()
  if (readError) {
    console.error("[updateLead]", readError.code)
    return { ok: false, error: SAVE_ERROR }
  }
  if (!current) return { ok: false, error: "This lead no longer exists." }

  const phoneRequired = Boolean(current.phone)
  const parsed = leadFormSchema({ phoneRequired }).safeParse(input)
  if (!parsed.success) return { ok: false, ...formError(parsed.error) }
  const form = leadFromForm(parsed.data, { phoneRequired })
  if (!form.ok) return { ok: false, error: SAVE_ERROR }
  const { columns } = form

  if (
    !allowDuplicate &&
    columns.phone_normalized &&
    columns.phone_normalized !== current.phone_normalized
  ) {
    const duplicate = await findPhoneDuplicate(columns.phone_normalized)
    if ("failed" in duplicate) {
      return { ok: false, error: "Couldn't check for duplicates. Try again." }
    }
    if (duplicate.match) return duplicateResult(duplicate.match)
  }

  const { data, error } = await supabase
    .from("leads")
    .update(columns)
    .eq("id", id)
    .select(LEAD_ROW_SELECT)
    .maybeSingle()
  if (error) {
    console.error("[updateLead]", error.code)
    return { ok: false, error: SAVE_ERROR }
  }
  // RLS hides a lead that's gone and refuses one in a pending transfer.
  if (!data) {
    return {
      ok: false,
      error: "This lead can't be edited. It may be gone, or in a pending transfer.",
    }
  }

  refresh()
  return { ok: true, data: toLeadRow(data) }
}

/** Saves the lead's note. No `refresh()`: the row is patched on the client. */
export async function saveLeadNotes(
  id: string,
  notes: string,
): Promise<ActionResult<{ notes: string | null }>> {
  await getCurrentUser()
  const parsed = leadNotesSchema.safeParse(notes)
  if (!parsed.success || !z.uuid().safeParse(id).success) {
    return { ok: false, error: "Couldn't save the note." }
  }
  const value = cleanNotes(parsed.data)
  if (value !== null && value.length > 5000) {
    return { ok: false, error: "A note can have at most 5000 characters." }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from("leads")
    .update({ notes: value })
    .eq("id", id)
    .select("notes")
    .maybeSingle()
  if (error) {
    console.error("[saveLeadNotes]", error.code)
    return { ok: false, error: "Couldn't save the note." }
  }
  if (!data) {
    return { ok: false, error: "This lead can't be edited. It may be gone, or in a pending transfer." }
  }
  return { ok: true, data: { notes: data.notes } }
}

/**
 * Saves contact fields from the expanded view (owner name, email, Facebook,
 * Instagram). Returns the stored values. No `refresh()`.
 */
export async function updateLeadContact(
  id: string,
  patch: Partial<Record<ContactField, string>>,
): Promise<ActionResult<Partial<Record<ContactField, string | null>>>> {
  await getCurrentUser()
  const parsed = contactPatchSchema.safeParse(patch)
  if (!parsed.success || !z.uuid().safeParse(id).success) {
    return { ok: false, error: "Couldn't save the contact details." }
  }

  const values: Partial<Record<ContactField, string | null>> = {}
  for (const [field, raw] of Object.entries(parsed.data) as [ContactField, string][]) {
    const cleaned = cleanContactField(field, raw)
    if (!cleaned.ok) return { ok: false, error: cleaned.error, field }
    values[field] = cleaned.value
  }
  if (Object.keys(values).length === 0) {
    return { ok: false, error: "Couldn't save the contact details." }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from("leads")
    .update(values)
    .eq("id", id)
    .select("owner_name, email, facebook_url, instagram_url")
    .maybeSingle()
  if (error) {
    console.error("[updateLeadContact]", error.code)
    return { ok: false, error: "Couldn't save the contact details." }
  }
  if (!data) {
    return { ok: false, error: "This lead can't be edited. It may be gone, or in a pending transfer." }
  }
  return {
    ok: true,
    data: Object.fromEntries(
      (Object.keys(values) as ContactField[]).map((field) => [field, data[field]]),
    ),
  }
}

/**
 * Deletes leads (`delete_leads`, one transaction). The delete policy decides:
 * a lead that's already gone or in a pending transfer is skipped, so the
 * result lists the ids that were deleted. Calls stay in the stats.
 */
export async function deleteLeads(
  ids: string[],
): Promise<ActionResult<{ deleted: string[]; requested: number }>> {
  await getCurrentUser()
  const parsed = leadIdsSchema.safeParse(ids)
  if (!parsed.success) {
    return {
      ok: false,
      error: `Select between 1 and ${MAX_SELECTED_LEADS.toLocaleString("en-GB")} leads to delete.`,
    }
  }
  const requested = new Set(parsed.data)

  const supabase = await createClient()
  const { data, error } = await supabase.rpc("delete_leads", { p_ids: [...requested] })
  if (error) {
    console.error("[deleteLeads]", error.code)
    return { ok: false, error: "Couldn't delete the leads. Try again." }
  }

  refresh()
  return { ok: true, data: { deleted: data, requested: requested.size } }
}

const STATUS_ERROR = "Couldn't save the status. Try again."

/** A database refusal as a message for the user (`set_lead_status`). */
function statusErrorMessage(error: { code?: string; message: string }): string {
  switch (error.code) {
    case "42501":
      return "You can't change this lead's status."
    case "P0002":
      return "This lead no longer exists."
    case "55000":
      if (error.message.includes("pending transfer")) return "This lead is in a pending transfer."
      // The admin's pick on a caller's lead that has left the queue.
      if (error.message.includes("caller has changed")) return "The caller has changed this lead."
      return "This lead is sold and can't be changed."
    // The function words these itself ("Pick a callback time in the future").
    case "22023":
      return error.message
    default:
      return STATUS_ERROR
  }
}

/**
 * Picking a status is logging the call (PRD §4.2): `set_lead_status` changes
 * the lead, counts the dial and keeps what Undo needs. It returns the lead's
 * new fields and the id of the log row. No `refresh()`: the row is patched on
 * the client, so a lead that left the filter stays in place.
 */
export async function setLeadStatus(
  leadId: string,
  pick: StatusPick,
): Promise<ActionResult<{ changeId: number; lead: LeadStatusPatch }>> {
  await getCurrentUser()
  const parsed = statusPickSchema.safeParse(pick)
  if (!parsed.success || !z.uuid().safeParse(leadId).success) {
    return { ok: false, error: parsed.success ? STATUS_ERROR : (parsed.error.issues[0]?.message ?? STATUS_ERROR) }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc("set_lead_status", {
    p_lead_id: leadId,
    p_status: parsed.data.status,
    p_details: pickDetails(parsed.data),
  })
  if (error) {
    console.error("[setLeadStatus]", error.code)
    return { ok: false, error: statusErrorMessage(error) }
  }

  const result = setLeadStatusResultSchema.safeParse(data)
  if (!result.success) {
    console.error("[setLeadStatus] unexpected result")
    return { ok: false, error: STATUS_ERROR }
  }
  return { ok: true, data: { changeId: result.data.change_id, lead: result.data.lead } }
}

/** Why `undo_status_change` refused, from the message the function raises. */
const UNDO_REFUSED: Record<string, string> = {
  undo_too_late: "Too late to undo.",
  undo_superseded: "Can't undo: this lead was changed again.",
  undo_locked: "Can't undo: this lead is in a pending transfer.",
  undo_lead_gone: "Can't undo: this lead was deleted.",
  undo_sold: "Can't undo a sale here. Cancel it on the Sales page.",
  undo_not_found: "Nothing to undo. It may be undone already.",
}

/**
 * Undoes a status pick: the lead goes back to its earlier status and the call
 * isn't counted. Allowed for the user's own latest change on the lead, for 15
 * seconds (the toast shows 10). Notes and contact details saved with the pick
 * stay. Returns the lead's restored fields. No `refresh()`.
 */
export async function undoStatusChange(
  changeId: number,
): Promise<ActionResult<{ lead: LeadStatusPatch }>> {
  await getCurrentUser()
  const parsed = changeIdSchema.safeParse(changeId)
  if (!parsed.success) return { ok: false, error: "Nothing to undo." }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc("undo_status_change", {
    p_change_id: parsed.data,
  })
  if (error) {
    console.error("[undoStatusChange]", error.code)
    return { ok: false, error: UNDO_REFUSED[error.message] ?? "Couldn't undo. Try again." }
  }

  const lead = leadStatusPatchSchema.safeParse(data)
  if (!lead.success) {
    console.error("[undoStatusChange] unexpected result")
    return { ok: false, error: "Couldn't undo. Try again." }
  }
  return { ok: true, data: { lead: lead.data } }
}
