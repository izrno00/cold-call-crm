"use client"

import type { ActionResult } from "@/lib/action-result"
import { cn } from "@/lib/utils"

import type { LeadRow } from "../queries"
import { LeadContactDetails, LeadContactText, type SaveContact } from "./lead-contact-details"
import { detailsId } from "./lead-row-actions"
import { LeadNotes, LeadNotesText } from "./lead-notes"
import { LeadStatusDetails } from "./lead-status-details"

/**
 * The panel under an expanded row: notes, contact details and status details
 * (PRD §7.3). The web audit section comes with M8. `stacked` puts them in one
 * column, for the narrow panel on the dashboard. A lead that is being sent is
 * read-only.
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
  const locked = lead.pending_transfer_id !== null

  return (
    <div
      id={detailsId(lead.id)}
      className={cn(
        "grid gap-6 py-2",
        !stacked && "md:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,1.5fr)]",
      )}
    >
      {locked ? (
        <>
          <p className="col-span-full text-sm text-muted-foreground">
            You can&apos;t change this lead while it&apos;s being sent.
          </p>
          <LeadNotesText notes={lead.notes} />
          <LeadContactText lead={lead} />
        </>
      ) : (
        <>
          <LeadNotes leadId={lead.id} notes={lead.notes} onSave={onSaveNotes} />
          <LeadContactDetails lead={lead} onSave={onSaveContact} />
        </>
      )}
      <LeadStatusDetails lead={lead} timezone={timezone} />
    </div>
  )
}
