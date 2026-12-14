"use client"

import { DatePicker } from "@/components/date-picker"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { todayIn } from "@/lib/time"

import { SALE_NOTE_MAX } from "../schemas"

type FieldErrorValue = { message?: string }

/** The day of a payment, today at the latest. */
export function PaymentDateField({
  value,
  timezone,
  error,
  onChange,
}: {
  value: string
  /** The admin's: the latest payment date is today there. */
  timezone: string
  error?: FieldErrorValue
  onChange: (day: string) => void
}) {
  const today = todayIn(new Date(), timezone)
  return (
    <Field data-invalid={error !== undefined}>
      <FieldLabel htmlFor="payment-date">Payment date</FieldLabel>
      <DatePicker
        id="payment-date"
        value={value}
        today={today}
        max={today}
        invalid={error !== undefined}
        onChange={onChange}
      />
      {error && <FieldError errors={[error]} />}
    </Field>
  )
}

/** The note of a payment, which the caller gets to see. */
export function PaymentNoteField({
  error,
  ...textarea
}: { error?: FieldErrorValue } & Omit<React.ComponentProps<typeof Textarea>, "id">) {
  return (
    <Field data-invalid={error !== undefined}>
      <FieldLabel htmlFor="payment-note">Note (optional)</FieldLabel>
      <Textarea
        {...textarea}
        id="payment-note"
        rows={2}
        maxLength={SALE_NOTE_MAX}
        className="max-h-48 min-h-16"
        aria-invalid={error !== undefined}
      />
      {error ? (
        <FieldError errors={[error]} />
      ) : (
        <FieldDescription>The caller sees this.</FieldDescription>
      )}
    </Field>
  )
}
