"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useTransition } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { UsernameStatusText } from "@/features/auth/components/username-status"
import { useUsernameCheck } from "@/features/auth/use-username-check"

import { updateUsername } from "../actions"
import { usernameFormSchema, type UsernameFormInput } from "../schemas"

export function UsernameForm({ username }: { username: string }) {
  const [pending, startTransition] = useTransition()

  const form = useForm<UsernameFormInput>({
    resolver: zodResolver(usernameFormSchema),
    defaultValues: { username },
  })
  const value = useWatch({ control: form.control, name: "username" })
  const status = useUsernameCheck(value, username)

  function onSubmit(values: UsernameFormInput) {
    if (status === "taken") {
      form.setError("username", { message: "That username is taken." })
      return
    }
    startTransition(async () => {
      const result = await updateUsername(values)
      if (result.ok) {
        toast.success("Username saved")
        form.reset({ username: values.username })
      } else if (result.field === "username") {
        form.setError("username", { message: result.error })
      } else {
        toast.error(result.error)
      }
    })
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <Controller
        name="username"
        control={form.control}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid || status === "taken"}>
            <FieldLabel htmlFor="settings-username">Username</FieldLabel>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                {...field}
                onChange={(e) => field.onChange(e.target.value.toLowerCase())}
                id="settings-username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={fieldState.invalid || status === "taken"}
                className="sm:max-w-xs"
              />
              <Button
                type="submit"
                variant="outline"
                disabled={pending || status === "unchanged"}
              >
                {pending ? "Saving…" : "Save"}
              </Button>
            </div>
            {fieldState.invalid ? (
              <FieldError errors={[fieldState.error]} />
            ) : (
              <UsernameStatusText status={status === "unchanged" ? "idle" : status} />
            )}
          </Field>
        )}
      />
    </form>
  )
}
