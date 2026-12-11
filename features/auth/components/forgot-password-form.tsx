"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { RiMailCheckLine } from "@remixicon/react"
import Link from "next/link"
import { useState, useTransition } from "react"
import { Controller, useForm } from "react-hook-form"

import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"

import { requestPasswordReset } from "../actions"
import { forgotPasswordSchema, type ForgotPasswordInput } from "../schemas"

export function ForgotPasswordForm() {
  const [pending, startTransition] = useTransition()
  const [sent, setSent] = useState(false)

  const form = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  })

  function onSubmit(values: ForgotPasswordInput) {
    startTransition(async () => {
      const result = await requestPasswordReset(values)
      if (result.ok) setSent(true)
      else form.setError("root", { message: result.error })
    })
  }

  if (sent) {
    return (
      <div className="flex flex-col gap-4" role="status">
        <div className="flex items-start gap-3">
          <RiMailCheckLine className="mt-0.5 size-5 shrink-0" aria-hidden />
          <p className="text-sm">
            If an account exists for that email, we sent a reset link. It
            expires in 24 hours.
          </p>
        </div>
        <Button variant="outline" render={<Link href="/login" />}>
          Back to sign in
        </Button>
      </div>
    )
  }

  const rootError = form.formState.errors.root?.message

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <Controller
          name="email"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              <Input
                {...field}
                id="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                aria-invalid={fieldState.invalid}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        {rootError && <FieldError>{rootError}</FieldError>}
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Sending…" : "Send reset link"}
        </Button>
        <FieldDescription className="text-center">
          <Link href="/login">Back to sign in</Link>
        </FieldDescription>
      </FieldGroup>
    </form>
  )
}
