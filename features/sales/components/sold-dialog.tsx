"use client"

import { ResponsiveDialog } from "@/components/responsive-dialog"
import { amountToText } from "@/lib/money-input"
import { todayIn } from "@/lib/time"

import type { SaleFormValues } from "../schemas"
import { SaleForm, type SaleFormFailure } from "./sale-form"

/** What the Sold form needs to know about a lead. */
export type SoldLead = {
  id: string
  company: string
  agreed_price: number | null
  /** The caller who earns the commission. Null for the admin's own lead, which has none. */
  owner: { username: string } | null
}

/**
 * Mark Sold (PRD §9.5). It stays open until the server has answered, so an
 * error doesn't lose what was typed. The lead stays while the dialog closes.
 */
export function SoldDialog({
  lead,
  open,
  timezone,
  busy,
  onClose,
  onSubmit,
}: {
  lead: SoldLead | null
  open: boolean
  /** The admin's timezone. */
  timezone: string
  /** The sale is being saved: the dialog can't be closed meanwhile. */
  busy: boolean
  onClose: () => void
  onSubmit: (values: SaleFormValues) => Promise<SaleFormFailure | null>
}) {
  return (
    <ResponsiveDialog
      open={open && lead !== null}
      onOpenChange={(next) => {
        if (!next && !busy) onClose()
      }}
      title="Mark as Sold"
      description={
        lead &&
        (lead.owner
          ? `${lead.company} · ${lead.owner.username} earns the commission.`
          : `${lead.company} · Your own lead, so there is no commission.`)
      }
      className="sm:max-w-lg"
    >
      {open && lead && (
        <SaleForm
          key={lead.id}
          selling
          defaultValues={{
            amount: amountToText(lead.agreed_price),
            soldOn: todayIn(new Date(), timezone),
            commission: lead.owner ? "" : null,
            commissionPaid: false,
            note: "",
          }}
          timezone={timezone}
          submitLabel="Mark Sold"
          onCancel={onClose}
          onSubmit={onSubmit}
        />
      )}
    </ResponsiveDialog>
  )
}
