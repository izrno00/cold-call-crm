"use client"

import { useTransition } from "react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { LEAD_STATUS_LABEL } from "@/lib/status"

import { cancelSale } from "../actions"
import type { SaleRow } from "../queries"

/** Confirms Cancel sale (PRD §9.5) and says what happens to the lead. */
export function CancelSaleDialog({
  sale,
  open,
  onOpenChange,
  onCancelled,
}: {
  sale: SaleRow
  open: boolean
  onOpenChange: (open: boolean) => void
  onCancelled: () => void
}) {
  const [pending, startTransition] = useTransition()
  const records = sale.commission ? "The sale and its commission are" : "The sale is"
  const status = sale.previous_status && LEAD_STATUS_LABEL[sale.previous_status]

  function confirm() {
    startTransition(async () => {
      try {
        const result = await cancelSale(sale.id)
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        onCancelled()
        toast.success("Sale cancelled", {
          description: status ? `${sale.company} is ${status} again.` : sale.company,
        })
      } catch {
        toast.error("Couldn't cancel the sale. Try again.")
      }
    })
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Cancel this sale?</AlertDialogTitle>
          <AlertDialogDescription>
            {status ? (
              <>
                {sale.company} goes back to{" "}
                <span className="font-medium text-foreground">{status}</span>. {records} deleted.
              </>
            ) : (
              <>The lead was deleted earlier, so it won&apos;t come back. {records} deleted.</>
            )}{" "}
            This can&apos;t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Keep sale</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={confirm} disabled={pending}>
            {pending ? "Cancelling…" : "Cancel sale"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
