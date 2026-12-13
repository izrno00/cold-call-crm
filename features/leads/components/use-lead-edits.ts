"use client"

import type { ActionResult } from "@/lib/action-result"
import { cleanNotes } from "@/lib/leads/form"

import { saveLeadNotes, updateLeadContact } from "../actions"
import type { LeadRow } from "../queries"
import type { SaveContact } from "./lead-contact-details"

/**
 * Saving the note and the contact details of the expanded view, for any page
 * that keeps its leads in client state (the lead table, the dashboard).
 */
export function useLeadEdits({
  getRow,
  patchLead,
}: {
  getRow: (id: string) => LeadRow | undefined
  patchLead: (id: string, patch: Partial<LeadRow>) => void
}) {
  /** Saves a note. The row is patched at once, so a quick collapse and reopen shows it. */
  async function saveNotes(
    id: string,
    notes: string,
  ): Promise<ActionResult<{ notes: string | null }>> {
    const previous = getRow(id)?.notes ?? null
    patchLead(id, { notes: cleanNotes(notes) })
    try {
      const result = await saveLeadNotes(id, notes)
      patchLead(id, { notes: result.ok ? result.data.notes : previous })
      return result
    } catch (error) {
      patchLead(id, { notes: previous })
      throw error
    }
  }

  const saveContact: SaveContact = async (id, patch) => {
    const result = await updateLeadContact(id, patch)
    if (result.ok) patchLead(id, result.data)
    return result
  }

  return { saveNotes, saveContact }
}
