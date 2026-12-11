"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { RiMailSendLine } from "@remixicon/react"
import { useTransition } from "react"
import { Controller, useForm } from "react-hook-form"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

import { sendInvite } from "../actions"
import { inviteSchema, type InviteInput } from "../schemas"

export function InviteForm() {
  const [pending, startTransition] = useTransition()

  const form = useForm<InviteInput>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { email: "" },
  })

  function onSubmit(values: InviteInput) {
    startTransition(async () => {
      const result = await sendInvite(values)
      if (result.ok) {
        toast.success(`Invite sent to ${values.email}`)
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
            <FieldLabel htmlFor="invite-email">Email</FieldLabel>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                {...field}
                id="invite-email"
                type="email"
                autoComplete="off"
                inputMode="email"
                placeholder="name@example.com"
                aria-invalid={fieldState.invalid}
                className="sm:max-w-sm"
              />
              <Button type="submit" disabled={pending}>
                <RiMailSendLine aria-hidden data-icon="inline-start" />
                {pending ? "Sending…" : "Send invite"}
              </Button>
            </div>
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        )}
      />
    </form>
  )
}
