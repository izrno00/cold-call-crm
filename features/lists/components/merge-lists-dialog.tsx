"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useTransition } from "react"
import { Controller, useForm } from "react-hook-form"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

import { mergeLists } from "../actions"
import { leadCountLabel } from "../format"
import type { ListSummary } from "../queries"
import { LIST_NAME_MAX, listNameSchema, type ListNameInput } from "../schemas"

export function MergeListsDialog({
  lists,
  open,
  onOpenChange,
  onMerged,
}: {
  /** The selected lists (2 or more). */
  lists: ListSummary[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onMerged: (id: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {/* Mounted only while open, so the form starts fresh every time. */}
        <MergeForm
          lists={lists}
          onCancel={() => onOpenChange(false)}
          onMerged={onMerged}
        />
      </DialogContent>
    </Dialog>
  )
}

function MergeForm({
  lists,
  onCancel,
  onMerged,
}: {
  lists: ListSummary[]
  onCancel: () => void
  onMerged: (id: string) => void
}) {
  const [pending, startTransition] = useTransition()
  const form = useForm<ListNameInput>({
    resolver: zodResolver(listNameSchema),
    defaultValues: { name: "" },
  })
  const total = lists.reduce((sum, l) => sum + l.leadCount, 0)

  function onSubmit(values: ListNameInput) {
    startTransition(async () => {
      const result = await mergeLists({
        name: values.name,
        listIds: lists.map((l) => l.id),
      })
      if (result.ok) {
        toast.success("Lists merged")
        onMerged(result.data.id)
      } else if (result.field === "name") {
        form.setError("name", { message: result.error })
      } else {
        toast.error(result.error)
      }
    })
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="contents">
      <DialogHeader>
        <DialogTitle>Merge {lists.length} lists</DialogTitle>
        <DialogDescription>
          {leadCountLabel(total)} go into one new list.
        </DialogDescription>
      </DialogHeader>
      <ul className="flex max-h-40 flex-col gap-1 overflow-y-auto rounded-2xl border p-3 text-sm">
        {lists.map((list) => (
          <li key={list.id} className="flex justify-between gap-3">
            <span className="min-w-0 break-words">{list.name}</span>
            <span className="shrink-0 text-muted-foreground">{list.leadCount}</span>
          </li>
        ))}
      </ul>
      <Controller
        name="name"
        control={form.control}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor="merge-list-name">New list name</FieldLabel>
            <Input
              {...field}
              id="merge-list-name"
              autoComplete="off"
              autoFocus
              maxLength={LIST_NAME_MAX}
              placeholder="e.g. Slavonia salons"
              aria-invalid={fieldState.invalid}
            />
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            <FieldDescription>
              The old lists will be removed. &quot;Sent by&quot; labels are dropped.
            </FieldDescription>
          </Field>
        )}
      />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Merging…" : "Merge"}
        </Button>
      </DialogFooter>
    </form>
  )
}
