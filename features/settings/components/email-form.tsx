"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useTransition } from "react"
import { Controller, useForm } from "react-hook-form"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"

import { changeEmail } from "../actions"
import { emailFormSchema, type EmailFormInput } from "../schemas"

export function EmailForm({
  email,
  pendingEmail,
}: {
  email: string
  pendingEmail: string | null
}) {
  const [pending, startTransition] = useTransition()

  const form = useForm<EmailFormInput>({
    resolver: zodResolver(emailFormSchema),
    defaultValues: { email: "" },
  })

  function onSubmit(values: EmailFormInput) {
    startTransition(async () => {
      const result = await changeEmail(values)
      if (result.ok) {
        toast.success(`Check ${values.email} to confirm the change`)
        form.reset()
      } else if (result.field === "email") {
        form.setError("email", { message: result.error })
      } else {
        toast.error(result.error)
      }
    })
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <Controller
        name="email"
        control={form.control}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor="settings-email">Email</FieldLabel>
            <FieldDescription>
              You sign in with <span className="text-foreground">{email}</span>.
              {pendingEmail && (
                <>
                  {" "}
                  Waiting for{" "}
                  <span className="text-foreground">{pendingEmail}</span> to be
                  confirmed.
                </>
              )}
            </FieldDescription>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                {...field}
                id="settings-email"
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder="New email"
                aria-invalid={fieldState.invalid}
                className="sm:max-w-xs"
              />
              <Button type="submit" variant="outline" disabled={pending}>
                {pending ? "Sending…" : "Change email"}
              </Button>
            </div>
            {fieldState.invalid ? (
              <FieldError errors={[fieldState.error]} />
            ) : (
              <FieldDescription>
                We&apos;ll email a link to the new address. Your email
                changes when you open it.
              </FieldDescription>
            )}
          </Field>
        )}
      />
    </form>
  )
}
