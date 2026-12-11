"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useTransition } from "react"
import { useForm } from "react-hook-form"

import { Button } from "@/components/ui/button"
import { FieldError, FieldGroup } from "@/components/ui/field"

import { resetPassword } from "../actions"
import { newPasswordSchema, type NewPasswordInput } from "../schemas"
import { NewPasswordFields } from "./new-password-fields"

export function ResetPasswordForm() {
  const [pending, startTransition] = useTransition()

  const form = useForm<NewPasswordInput>({
    resolver: zodResolver(newPasswordSchema),
    defaultValues: { password: "", confirm: "" },
  })

  function onSubmit(values: NewPasswordInput) {
    startTransition(async () => {
      const result = await resetPassword(values)
      if (result && !result.ok) form.setError("root", { message: result.error })
    })
  }

  const rootError = form.formState.errors.root?.message

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <NewPasswordFields control={form.control} passwordLabel="New password" />
        {rootError && <FieldError>{rootError}</FieldError>}
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Saving…" : "Save password"}
        </Button>
      </FieldGroup>
    </form>
  )
}
