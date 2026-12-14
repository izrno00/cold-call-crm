"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useState, useTransition } from "react"
import { Controller, useForm } from "react-hook-form"
import { toast } from "sonner"

import { ResponsiveDialog } from "@/components/responsive-dialog"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { FieldError, FieldGroup } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import type { ActionResult } from "@/lib/action-result"
import { formatMoney } from "@/lib/money"
import { amountToText } from "@/lib/money-input"
import { todayIn } from "@/lib/time"

import { recordPayment, updatePayment } from "../actions"
import type { CommissionPayment, SaleCommission } from "../queries"
import {
  PAYMENT_FORM_FIELDS,
  paymentFormSchema,
  type PaymentFormField,
  type PaymentFormValues,
} from "../schemas"
import { AmountField } from "./amount-field"
import { PaymentDateField, PaymentNoteField } from "./payment-fields"

const isFormField = (field: string | undefined): field is PaymentFormField =>
  (PAYMENT_FORM_FIELDS as readonly (string | undefined)[]).includes(field)

/**
 * Record payment, or Edit payment when there is one. A new payment starts as
 * all that is owed, today, so saving it as it is settles the sale.
 */
export function PaymentDialog({
  commission,
  company,
  payment,
  timezone,
  open,
  onOpenChange,
}: {
  commission: SaleCommission
  company: string
  payment: CommissionPayment | null
  /** The admin's: the latest payment date is today there. */
  timezone: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={payment ? "Edit payment" : "Record payment"}
      description={company}
      className="sm:max-w-lg"
    >
      {open && (
        <PaymentForm
          defaultValues={{
            amount: amountToText(payment ? payment.amount : commission.owed),
            paidOn: payment ? payment.paid_on : todayIn(new Date(), timezone),
            note: payment?.note ?? "",
          }}
          timezone={timezone}
          hint={
            payment
              ? `At most ${formatMoney(commission.owed + payment.amount)}`
              : `${formatMoney(commission.owed)} is owed. Enter less for a part payment.`
          }
          submitLabel={payment ? "Save" : "Record payment"}
          onCancel={() => onOpenChange(false)}
          onSubmit={async (values) => {
            const result = await (payment
              ? updatePayment(payment.id, values)
              : recordPayment(commission.id, values))
            if (!result.ok) return result
            onOpenChange(false)
            toast.success(payment ? "Payment saved" : "Payment recorded", { description: company })
            return null
          }}
        />
      )}
    </ResponsiveDialog>
  )
}

function PaymentForm({
  defaultValues,
  timezone,
  hint,
  submitLabel,
  onCancel,
  onSubmit,
}: {
  defaultValues: PaymentFormValues
  timezone: string
  /** Under the amount. */
  hint: string
  submitLabel: string
  onCancel: () => void
  /** Resolves to what went wrong, or null once saved (the form is gone by then). */
  onSubmit: (values: PaymentFormValues) => Promise<Extract<ActionResult, { ok: false }> | null>
}) {
  const [pending, startTransition] = useTransition()
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm({ resolver: zodResolver(paymentFormSchema), defaultValues })
  const { control } = form

  // The action parses the same text again, so it gets the form's values.
  const submit = form.handleSubmit(() => {
    setFormError(null)
    startTransition(async () => {
      try {
        const failure = await onSubmit(form.getValues())
        if (!failure) return
        if (isFormField(failure.field)) form.setError(failure.field, { message: failure.error })
        else setFormError(failure.error)
      } catch {
        setFormError("Couldn't save the payment. Try again.")
      }
    })
  })

  return (
    <form onSubmit={submit} noValidate className="contents">
      <FieldGroup className="gap-4">
        <Controller
          name="amount"
          control={control}
          render={({ field, fieldState }) => (
            <AmountField
              {...field}
              id="payment-amount"
              label="Amount (EUR)"
              hint={hint}
              error={fieldState.error}
            />
          )}
        />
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
          render={({ field, fieldState }) => (
            <PaymentNoteField {...field} error={fieldState.error} />
          )}
        />
        {formError && <FieldError role="alert">{formError}</FieldError>}
      </FieldGroup>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending && <Spinner data-icon="inline-start" />}
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  )
}
