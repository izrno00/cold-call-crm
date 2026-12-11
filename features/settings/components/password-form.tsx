"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useTransition } from "react"
import { Controller, useForm } from "react-hook-form"
import { toast } from "sonner"

import { PasswordInput } from "@/components/password-input"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { NewPasswordFields } from "@/features/auth/components/new-password-fields"

import { changePassword } from "../actions"
import { passwordFormSchema, type PasswordFormInput } from "../schemas"

export function PasswordForm() {
  const [pending, startTransition] = useTransition()

  const form = useForm<PasswordFormInput>({
    resolver: zodResolver(passwordFormSchema),
    defaultValues: { current: "", password: "", confirm: "" },
  })

  function onSubmit(values: PasswordFormInput) {
    startTransition(async () => {
      const result = await changePassword(values)
      if (result.ok) {
        toast.success("Password updated. Other devices were signed out.")
        form.reset()
      } else if (result.field === "current" || result.field === "password") {
        form.setError(result.field, { message: result.error })
      } else {
        toast.error(result.error)
      }
    })
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup className="max-w-sm">
        <Controller
          name="current"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="current-password">Current password</FieldLabel>
              <PasswordInput
                {...field}
                id="current-password"
                autoComplete="current-password"
                aria-invalid={fieldState.invalid}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <NewPasswordFields control={form.control} passwordLabel="New password" />
        <div>
          <Button type="submit" variant="outline" disabled={pending}>
            {pending ? "Saving…" : "Change password"}
          </Button>
        </div>
      </FieldGroup>
    </form>
  )
}
