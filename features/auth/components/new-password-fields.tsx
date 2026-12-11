"use client"

import { Controller, type Control, type FieldValues, type Path } from "react-hook-form"

import { PasswordInput } from "@/components/password-input"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"

/**
 * "New password" + "Confirm password" pair, used by onboarding, reset and
 * Settings. The form's schema must have `password` and `confirm` fields.
 */
export function NewPasswordFields<T extends FieldValues>({
  control,
  passwordLabel = "Password",
}: {
  control: Control<T>
  passwordLabel?: string
}) {
  return (
    <>
      <Controller
        name={"password" as Path<T>}
        control={control}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor="new-password">{passwordLabel}</FieldLabel>
            <PasswordInput
              {...field}
              id="new-password"
              autoComplete="new-password"
              aria-invalid={fieldState.invalid}
            />
            {fieldState.invalid ? (
              <FieldError errors={[fieldState.error]} />
            ) : (
              <FieldDescription>At least 8 characters.</FieldDescription>
            )}
          </Field>
        )}
      />
      <Controller
        name={"confirm" as Path<T>}
        control={control}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor="confirm-password">Confirm password</FieldLabel>
            <PasswordInput
              {...field}
              id="confirm-password"
              autoComplete="new-password"
              aria-invalid={fieldState.invalid}
            />
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        )}
      />
    </>
  )
}
