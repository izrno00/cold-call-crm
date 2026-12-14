"use client"

import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { formatMoney } from "@/lib/money"
import { parseAmount } from "@/lib/money-input"

/** An amount in euros as text, with the amount as it was understood under it. */
export function AmountField({
  id,
  label,
  hint,
  error,
  allowZero,
  ...input
}: {
  id: string
  label: string
  hint?: string
  error?: { message?: string }
  allowZero?: boolean
} & Omit<React.ComponentProps<typeof Input>, "id" | "type" | "inputMode" | "value"> & {
    value: string
  }) {
  const parsed = parseAmount(input.value, { allowZero })
  return (
    <Field data-invalid={error !== undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        {...input}
        id={id}
        inputMode="decimal"
        autoComplete="off"
        placeholder="e.g. 450 or 1.200,50"
        aria-invalid={error !== undefined}
        aria-required
      />
      {error ? (
        <FieldError errors={[error]} />
      ) : (
        (parsed.ok || hint) && (
          <FieldDescription aria-live="polite">
            {parsed.ok && `= ${formatMoney(parsed.value)}`}
            {parsed.ok && hint && " · "}
            {hint}
          </FieldDescription>
        )
      )}
    </Field>
  )
}
