"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useState, useTransition } from "react"
import { Controller, useForm } from "react-hook-form"

import { DatePicker } from "@/components/date-picker"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { DialogFooter } from "@/components/ui/dialog"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import type { ActionResult } from "@/lib/action-result"
import { formatMoney } from "@/lib/money"
import { todayIn } from "@/lib/time"

import {
  SALE_FORM_FIELDS,
  SALE_NOTE_MAX,
  saleFormSchema,
  type SaleFormField,
  type SaleFormValues,
} from "../schemas"
import { AmountField } from "./amount-field"

export type SaleFormFailure = Extract<ActionResult, { ok: false }>

const isFormField = (field: string | undefined): field is SaleFormField =>
  (SALE_FORM_FIELDS as readonly (string | undefined)[]).includes(field)

/**
 * The fields of a sale, for Mark Sold and Edit sale (PRD §9.5). A null
 * commission in the defaults means that the sale has none: the admin's own.
 */
export function SaleForm({
  defaultValues,
  timezone,
  selling = false,
  paid = 0,
  submitLabel,
  onCancel,
  onSubmit,
}: {
  defaultValues: SaleFormValues
  /** The admin's: the latest sale date is today there. */
  timezone: string
  /** A new sale, which can have its commission paid already. */
  selling?: boolean
  /** What is already paid: the commission can't go below it. */
  paid?: number
  submitLabel: string
  onCancel: () => void
  /** Resolves to what went wrong, or null once saved (the form is gone by then). */
  onSubmit: (values: SaleFormValues) => Promise<SaleFormFailure | null>
}) {
  const [pending, startTransition] = useTransition()
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm({ resolver: zodResolver(saleFormSchema), defaultValues })
  const { control } = form
  const today = todayIn(new Date(), timezone)
  const hasCommission = defaultValues.commission !== null

  // The action parses the same text again, so it gets the form's values.
  const submit = form.handleSubmit(() => {
    setFormError(null)
    startTransition(async () => {
      const failure = await onSubmit(form.getValues())
      if (!failure) return
      if (isFormField(failure.field)) form.setError(failure.field, { message: failure.error })
      else setFormError(failure.error)
    })
  })

  return (
    <form onSubmit={submit} noValidate className="contents">
      <FieldGroup className="gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Controller
            name="amount"
            control={control}
            render={({ field, fieldState }) => (
              <AmountField
                {...field}
                id="sale-amount"
                label="Sale amount (EUR)"
                error={fieldState.error}
              />
            )}
          />
          <Controller
            name="soldOn"
            control={control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="sale-date">Sale date</FieldLabel>
                <DatePicker
                  id="sale-date"
                  value={field.value}
                  today={today}
                  max={today}
                  invalid={fieldState.invalid}
                  onChange={field.onChange}
                />
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />
        </div>
        {hasCommission && (
          <Controller
            name="commission"
            control={control}
            render={({ field, fieldState }) => (
              <AmountField
                {...field}
                value={field.value ?? ""}
                id="sale-commission"
                label="Commission (EUR)"
                allowZero
                hint={paid > 0 ? `${formatMoney(paid)} is already paid` : undefined}
                error={fieldState.error}
              />
            )}
          />
        )}
        {hasCommission && selling && (
          <Controller
            name="commissionPaid"
            control={control}
            render={({ field }) => (
              <Field orientation="horizontal">
                <Checkbox
                  id="sale-commission-paid"
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
                <FieldContent>
                  <FieldLabel htmlFor="sale-commission-paid">Commission already paid</FieldLabel>
                  <FieldDescription>Records the full payment with today&apos;s date.</FieldDescription>
                </FieldContent>
              </Field>
            )}
          />
        )}
        <Controller
          name="note"
          control={control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="sale-note">Note (optional)</FieldLabel>
              <Textarea
                {...field}
                id="sale-note"
                rows={3}
                maxLength={SALE_NOTE_MAX}
                className="max-h-48 min-h-20"
                aria-invalid={fieldState.invalid}
              />
              {fieldState.invalid ? (
                <FieldError errors={[fieldState.error]} />
              ) : (
                <FieldDescription>Only you see this.</FieldDescription>
              )}
            </Field>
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
