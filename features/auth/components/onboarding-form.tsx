"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useTransition } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

import { completeOnboarding } from "../actions"
import { onboardingSchema, type OnboardingInput } from "../schemas"
import { useUsernameCheck } from "../use-username-check"
import { NewPasswordFields } from "./new-password-fields"
import { UsernameStatusText } from "./username-status"

export function OnboardingForm({ email }: { email: string }) {
  const [pending, startTransition] = useTransition()

  const form = useForm<OnboardingInput>({
    resolver: zodResolver(onboardingSchema),
    defaultValues: { username: "", password: "", confirm: "" },
  })
  const username = useWatch({ control: form.control, name: "username" })
  const status = useUsernameCheck(username)

  function onSubmit(values: OnboardingInput) {
    if (status === "taken") {
      form.setError("username", { message: "That username is taken." })
      return
    }
    startTransition(async () => {
      const result = await completeOnboarding(values)
      if (result && !result.ok) {
        if (result.field === "username")
          form.setError("username", { message: result.error })
        else form.setError("root", { message: result.error })
      }
    })
  }

  const rootError = form.formState.errors.root?.message

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <Field data-disabled>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input id="email" type="email" value={email} readOnly disabled />
        </Field>
        <Controller
          name="username"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid || status === "taken"}>
              <FieldLabel htmlFor="username">Username</FieldLabel>
              <Input
                {...field}
                onChange={(e) => field.onChange(e.target.value.toLowerCase())}
                id="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={fieldState.invalid || status === "taken"}
              />
              {fieldState.invalid ? (
                <FieldError errors={[fieldState.error]} />
              ) : (
                <UsernameStatusText status={status} />
              )}
            </Field>
          )}
        />
        <NewPasswordFields control={form.control} />
        {rootError && <FieldError>{rootError}</FieldError>}
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Saving…" : "Continue"}
        </Button>
      </FieldGroup>
    </form>
  )
}
