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
import { formatMoney } from "@/lib/money"
import { formatCalendarDay } from "@/lib/time"

import { deletePayment } from "../actions"
import type { CommissionPayment } from "../queries"

/** Confirms deleting a payment, which makes its amount owed again. */
export function DeletePaymentDialog({
  payment,
  company,
  open,
  onOpenChange,
}: {
  payment: CommissionPayment
  company: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [pending, startTransition] = useTransition()
  const amount = formatMoney(payment.amount)

  function confirm() {
    startTransition(async () => {
      try {
        const result = await deletePayment(payment.id)
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        onOpenChange(false)
        toast.success("Payment deleted", { description: `${amount} · ${company}` })
      } catch {
        toast.error("Couldn't delete the payment. Try again.")
      }
    })
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this payment?</AlertDialogTitle>
          <AlertDialogDescription>
            The <span className="font-medium text-foreground">{amount}</span> paid on{" "}
            {formatCalendarDay(payment.paid_on)} for {company} will be owed again. This can&apos;t be
            undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Keep payment</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={confirm} disabled={pending}>
            {pending ? "Deleting…" : "Delete payment"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
