"use client"

import { SoldDialog } from "@/features/sales/components/sold-dialog"

import type { LeadFields, LeadRow } from "../queries"
import { StatusDialog } from "./status-dialog"
import type { StatusPicker } from "./use-status-picker"

/**
 * The pop-ups of the status menu: the details of a status, or the Sold form.
 * Only one is open at a time.
 */
export function StatusDialogs<T extends LeadFields = LeadRow>({
  picker,
  timezone,
  callerOf = () => null,
}: {
  picker: StatusPicker<T>
  timezone: string
  /**
   * The caller whose lead it is, or null for the user's own, which is all that
   * the lists with a status menu show. A caller earns a commission on a sale,
   * and their note on the lead can't be changed here.
   */
  callerOf?: (lead: T) => { username: string } | null
}) {
  const { popup, saving, closePopup } = picker
  const busy = popup ? saving.has(popup.lead.id) : false
  const sold = popup?.status === "sold" ? popup : null
  const details = popup && popup.status !== "sold" ? popup : null

  return (
    <>
      <StatusDialog
        popup={details}
        hideNote={details !== null && callerOf(details.lead) !== null}
        timezone={timezone}
        busy={busy}
        onClose={closePopup}
        onSubmit={(pick) => picker.submitPopup(details!.lead, pick)}
      />
      <SoldDialog
        lead={sold && { ...sold.lead, owner: callerOf(sold.lead) }}
        open={sold?.open ?? false}
        timezone={timezone}
        busy={busy}
        onClose={closePopup}
        onSubmit={(values) => picker.submitSold(sold!.lead, values)}
      />
    </>
  )
}
