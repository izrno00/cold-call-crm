"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useTransition } from "react"
import { Controller, useForm } from "react-hook-form"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

import {
  LIST_NAME_MAX,
  listNameSchema,
  type ListNameInput,
} from "../schemas"

type SubmitResult = { ok: true } | { ok: false; error: string }

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  submitLabel: string
  pendingLabel: string
  defaultName?: string
  /** Runs the Server Action. Close the dialog and toast in `onDone`. */
  submit: (input: ListNameInput) => Promise<SubmitResult>
  onDone: () => void
}

/** Shared by Create list and Rename list. */
export function ListNameDialog({ open, onOpenChange, ...rest }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {/* Mounted only while open, so the form starts fresh every time. */}
        <ListNameForm onCancel={() => onOpenChange(false)} {...rest} />
      </DialogContent>
    </Dialog>
  )
}

function ListNameForm({
  title,
  description,
  submitLabel,
  pendingLabel,
  defaultName = "",
  submit,
  onDone,
  onCancel,
}: Omit<Props, "open" | "onOpenChange"> & { onCancel: () => void }) {
  const [pending, startTransition] = useTransition()
  const form = useForm<ListNameInput>({
    resolver: zodResolver(listNameSchema),
    defaultValues: { name: defaultName },
  })

  function onSubmit(values: ListNameInput) {
    startTransition(async () => {
      const result = await submit(values)
      if (result.ok) onDone()
      else form.setError("name", { message: result.error })
    })
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="contents">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <Controller
        name="name"
        control={form.control}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor="list-name">List name</FieldLabel>
            <Input
              {...field}
              id="list-name"
              autoComplete="off"
              autoFocus
              maxLength={LIST_NAME_MAX}
              placeholder="e.g. Osijek salons"
              aria-invalid={fieldState.invalid}
            />
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        )}
      />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? pendingLabel : submitLabel}
        </Button>
      </DialogFooter>
    </form>
  )
}
