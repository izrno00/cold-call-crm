"use client"

import { toast } from "sonner"

import { ResponsiveDialog } from "@/components/responsive-dialog"
import { amountToText } from "@/lib/money-input"
import { monthLabel, monthOf } from "@/lib/months"

import { updateSale } from "../actions"
import type { SaleRow } from "../queries"
import { SaleForm } from "./sale-form"

/** Edit sale: amount, date, commission and note (PRD §9.5). */
export function EditSaleDialog({
  sale,
  timezone,
  open,
  onOpenChange,
}: {
  sale: SaleRow
  timezone: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Edit sale"
      description={sale.company}
      className="sm:max-w-lg"
    >
      {open && (
        <SaleForm
          defaultValues={{
            amount: amountToText(sale.sale_amount),
            soldOn: sale.sold_on,
            commission: sale.commission && amountToText(sale.commission.amount),
            commissionPaid: false,
            note: sale.note ?? "",
          }}
          paid={sale.commission?.paid}
          timezone={timezone}
          submitLabel="Save"
          onCancel={() => onOpenChange(false)}
          onSubmit={async (values) => {
            try {
              const result = await updateSale(sale.id, values)
              if (!result.ok) return result
            } catch {
              return { ok: false, error: "Couldn't save the sale. Try again." }
            }
            onOpenChange(false)
            const month = monthOf(values.soldOn)
            toast.success("Sale saved", {
              // It may have left the month on screen.
              description:
                month === monthOf(sale.sold_on) ? undefined : `It is now in ${monthLabel(month)}.`,
            })
            return null
          }}
        />
      )}
    </ResponsiveDialog>
  )
}
