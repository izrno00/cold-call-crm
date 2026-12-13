"use client"

import type { ActionResult } from "@/lib/action-result"
import { cn } from "@/lib/utils"

import type { LeadRow } from "../queries"
import { LeadContactDetails, type SaveContact } from "./lead-contact-details"
import { detailsId } from "./lead-row-actions"
import { LeadNotes } from "./lead-notes"
import { LeadStatusDetails } from "./lead-status-details"

/**
 * The panel under an expanded row: notes, contact details and status details
 * (PRD §7.3). The web audit section comes with M8. `stacked` puts them in one
 * column, for the narrow panel on the dashboard.
 */
export function LeadDetails({
  lead,
  timezone,
  stacked = false,
  onSaveNotes,
  onSaveContact,
}: {
  lead: LeadRow
  timezone: string
  stacked?: boolean
  onSaveNotes: (
    id: string,
    notes: string,
  ) => Promise<ActionResult<{ notes: string | null }>>
  onSaveContact: SaveContact
}) {
  return (
    <div
      id={detailsId(lead.id)}
      className={cn(
        "grid gap-6 py-2",
        !stacked && "md:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,1.5fr)]",
      )}
    >
      <LeadNotes leadId={lead.id} notes={lead.notes} onSave={onSaveNotes} />
      <LeadContactDetails lead={lead} onSave={onSaveContact} />
      <LeadStatusDetails lead={lead} timezone={timezone} />
    </div>
  )
}
