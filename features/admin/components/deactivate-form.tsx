"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import Link from "next/link"
import { useState, useTransition } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { toast } from "sonner"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Spinner } from "@/components/ui/spinner"
import { openDealsText, type DeactivationPreview } from "@/lib/admin/users"
import { formatMoney } from "@/lib/money"

import { deactivateUser } from "../actions"
import { deactivateFormSchema, type DeactivateFormValues } from "../schemas"

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`

/** The content of the Deactivate pop-up: what it affects, and what happens to the leads. */
export function DeactivateForm({
  userId,
  username,
  preview,
  onClose,
  onLoginNotBlocked,
}: {
  userId: string
  username: string
  preview: DeactivationPreview
  onClose: () => void
  /** The user is deactivated, but the block on the login failed. */
  onLoginNotBlocked: () => void
}) {
  const [pending, startTransition] = useTransition()
  const [formError, setFormError] = useState<string | null>(null)
  const { control, handleSubmit } = useForm<DeactivateFormValues>({
    resolver: zodResolver(deactivateFormSchema(username)),
    defaultValues: { leadsAction: "move", confirm: "" },
  })
  const deleting = useWatch({ control, name: "leadsAction" }) === "delete"
  const openDeals = openDealsText(preview)

  const submit = handleSubmit(({ leadsAction }) => {
    setFormError(null)
    startTransition(async () => {
      try {
        const result = await deactivateUser(userId, leadsAction)
        if (!result.ok) {
          setFormError(result.error)
          return
        }
        toast.success(`${username} is deactivated`, {
          description:
            preview.lists === 0
              ? undefined
              : leadsAction === "move"
                ? "Their lists are now in your Lists."
                : "Their lists and leads are deleted.",
        })
        if (result.data.loginBlocked) onClose()
        else onLoginNotBlocked()
      } catch {
        setFormError("Couldn't deactivate the user. Try again.")
      }
    })
  })

  return (
    <form onSubmit={submit} noValidate className="contents">
      {openDeals && (
        <Alert>
          <AlertTitle>{openDeals}</AlertTitle>
          <AlertDescription>
            Leads you take over earn no commission. To pay {username} for these, finish them in the{" "}
            <Link href="/admin/queue">queue</Link> first.
          </AlertDescription>
        </Alert>
      )}
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <Fact label="Lists">{preview.lists}</Fact>
        <Fact label="Leads">{preview.leads}</Fact>
        <Fact label="Call later">{preview.call_later}</Fact>
        <Fact label="Commission owed">{formatMoney(preview.owed)}</Fact>
      </dl>
      {preview.owed > 0 && (
        <p className="text-sm text-muted-foreground">
          The commission stays owed. You can pay it on this page or on the{" "}
          <Link href="/admin/sales" className="underline underline-offset-3 hover:text-foreground">
            Sales page
          </Link>
          , also later.
        </p>
      )}

      <FieldGroup className="gap-4">
        {preview.lists > 0 && (
          <Controller
            name="leadsAction"
            control={control}
            render={({ field }) => (
              <FieldSet>
                <FieldLegend variant="label">What happens to their leads?</FieldLegend>
                <RadioGroup value={field.value} onValueChange={field.onChange} disabled={pending}>
                  <FieldLabel>
                    <Field orientation="horizontal">
                      <RadioGroupItem value="move" />
                      <FieldContent>
                        <FieldTitle>Move them to me</FieldTitle>
                        <FieldDescription>
                          You get {count(preview.lists, "list")}, named &quot;{username} – [list
                          name]&quot;.
                        </FieldDescription>
                      </FieldContent>
                    </Field>
                  </FieldLabel>
                  <FieldLabel>
                    <Field orientation="horizontal">
                      <RadioGroupItem value="delete" />
                      <FieldContent>
                        <FieldTitle>Delete them</FieldTitle>
                        <FieldDescription>
                          {count(preview.lists, "list")} with {count(preview.leads, "lead")}. This
                          can&apos;t be undone.
                        </FieldDescription>
                      </FieldContent>
                    </Field>
                  </FieldLabel>
                </RadioGroup>
              </FieldSet>
            )}
          />
        )}
        {deleting && (
          <Controller
            name="confirm"
            control={control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="deactivate-confirm">Type {username} to confirm</FieldLabel>
                <Input
                  {...field}
                  id="deactivate-confirm"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={fieldState.invalid}
                />
                {fieldState.error && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />
        )}
        {formError && <FieldError role="alert">{formError}</FieldError>}
      </FieldGroup>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="destructive" disabled={pending}>
          {pending && <Spinner data-icon="inline-start" />}
          {deleting ? "Deactivate and delete leads" : "Deactivate"}
        </Button>
      </DialogFooter>
    </form>
  )
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium tabular-nums">{children}</dd>
    </div>
  )
}
