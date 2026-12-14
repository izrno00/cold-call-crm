"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { RiMoneyEuroCircleLine } from "@remixicon/react"
import { useState, useTransition } from "react"
import { Controller, useForm } from "react-hook-form"
import { toast } from "sonner"

import { ResponsiveDialog } from "@/components/responsive-dialog"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { FieldError, FieldGroup } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import type { CommissionRow } from "@/features/payments/queries"
import { useTransientOpen } from "@/hooks/use-transient-open"
import { formatMoney } from "@/lib/money"
import { commissionTotals } from "@/lib/payments/totals"
import { formatCalendarDay, todayIn } from "@/lib/time"

import { payAllOwed } from "../actions"
import { payAllFormSchema } from "../schemas"
import { PaymentDateField, PaymentNoteField } from "./payment-fields"

/**
 * The button and pop-up that settle every open commission of a user at once
 * (PRD §9.5). There is no button when nothing is owed.
 */
export function PayAllOwed({
  userId,
  username,
  commissions,
  timezone,
}: {
  userId: string
  username: string
  /** The ones something is still owed on. */
  commissions: readonly CommissionRow[]
  /** The admin's: the latest payment date is today there. */
  timezone: string
}) {
  const [open, setOpen] = useTransientOpen()
  return (
    <>
      {commissions.length > 0 && (
        <Button onClick={() => setOpen(true)}>
          <RiMoneyEuroCircleLine aria-hidden data-icon="inline-start" />
          Pay all owed
        </Button>
      )}
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title="Pay all owed"
        description={`Records a payment to ${username} for each of these sales.`}
        className="sm:max-w-lg"
      >
        {open && (
          <PayAllForm
            userId={userId}
            username={username}
            commissions={commissions}
            timezone={timezone}
            onClose={() => setOpen(false)}
          />
        )}
      </ResponsiveDialog>
    </>
  )
}

function PayAllForm({
  userId,
  username,
  commissions,
  timezone,
  onClose,
}: {
  userId: string
  username: string
  commissions: readonly CommissionRow[]
  timezone: string
  onClose: () => void
}) {
  const [pending, startTransition] = useTransition()
  const [formError, setFormError] = useState<string | null>(null)
  const { control, handleSubmit, setError } = useForm({
    resolver: zodResolver(payAllFormSchema),
    defaultValues: { paidOn: todayIn(new Date(), timezone), note: "" },
  })
  // What is listed is what gets paid: the database refuses any other total.
  const total = commissionTotals(commissions).owed

  const submit = handleSubmit((values) => {
    setFormError(null)
    startTransition(async () => {
      try {
        const result = await payAllOwed(userId, values, total)
        if (result.ok) {
          onClose()
          toast.success("Everything owed is marked as paid", {
            description: `${username} · ${formatMoney(total)}`,
          })
        } else if (result.field === "paidOn" || result.field === "note") {
          setError(result.field, { message: result.error })
        } else {
          setFormError(result.error)
        }
      } catch {
        setFormError("Couldn't save the payments. Try again.")
      }
    })
  })

  return (
    <form onSubmit={submit} noValidate className="contents">
      <div className="rounded-3xl border text-sm">
        <ul
          className="flex max-h-56 flex-col divide-y overflow-y-auto"
          aria-label="Sales with commission owed"
          // Scrollable, so the keyboard has to reach it.
          tabIndex={0}
        >
          {commissions.map((commission) => (
            <li key={commission.id} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
              <div className="flex min-w-0 flex-col">
                <span className="break-words">{commission.company}</span>
                <span className="text-xs text-muted-foreground">
                  {formatCalendarDay(commission.sold_on)}
                  {commission.paid > 0 && ` · ${formatMoney(commission.paid)} already paid`}
                </span>
              </div>
              <span className="shrink-0 tabular-nums">{formatMoney(commission.owed)}</span>
            </li>
          ))}
        </ul>
        <p
          className="flex items-baseline justify-between gap-3 border-t px-4 py-3 font-medium"
          aria-live="polite"
        >
          <span>
            Total for {commissions.length} {commissions.length === 1 ? "sale" : "sales"}
          </span>
          <span className="tabular-nums">{formatMoney(total)}</span>
        </p>
      </div>
      <FieldGroup className="gap-4">
        <Controller
          name="paidOn"
          control={control}
          render={({ field, fieldState }) => (
            <PaymentDateField
              value={field.value}
              timezone={timezone}
              error={fieldState.error}
              onChange={field.onChange}
            />
          )}
        />
        <Controller
          name="note"
          control={control}
          render={({ field, fieldState }) => <PaymentNoteField {...field} error={fieldState.error} />}
        />
        {formError && <FieldError role="alert">{formError}</FieldError>}
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending || total === 0}>
          {pending && <Spinner data-icon="inline-start" />}
          Mark {formatMoney(total)} as paid
        </Button>
      </DialogFooter>
    </form>
  )
}
