"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useId } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"

import { ResponsiveDialog } from "@/components/responsive-dialog"
import { Button } from "@/components/ui/button"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"
import { DialogFooter } from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Spinner } from "@/components/ui/spinner"
import { leadsText } from "@/lib/transfers/summary"

import type { PendingTransfer } from "../queries"
import { acceptFormSchema, type AcceptFormValues } from "../schemas"
import type { TargetList } from "./incoming-transfer"

type Props = {
  transfer: PendingTransfer
  lists: readonly TargetList[]
  accepting: boolean
  /** Resolves to a message for the list field, or null. */
  onAccept: (values: AcceptFormValues) => Promise<string | null>
}

/** Where selected leads go: a new list (the default) or one of the user's own. */
export function AcceptDialog({
  open,
  onOpenChange,
  ...props
}: Props & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { transfer, accepting } = props
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(next) => !accepting && onOpenChange(next)}
      title={`Accept ${leadsText(transfer.leadCount)}`}
      description={`From ${transfer.username}. Choose where they go.`}
      className="sm:max-w-md"
    >
      {open && <AcceptForm {...props} onClose={() => onOpenChange(false)} />}
    </ResponsiveDialog>
  )
}

function AcceptForm({
  transfer,
  lists,
  accepting,
  onAccept,
  onClose,
}: Props & { onClose: () => void }) {
  const id = useId()
  const { control, handleSubmit, setError, clearErrors } = useForm<AcceptFormValues>({
    resolver: zodResolver(acceptFormSchema),
    defaultValues: { mode: "new", listId: "" },
  })
  const mode = useWatch({ control, name: "mode" })
  const byId = new Map(lists.map((list) => [list.id, list]))

  const submit = handleSubmit(async (values) => {
    const listError = await onAccept(values)
    if (listError) setError("listId", { message: listError })
  })

  return (
    <form onSubmit={submit} noValidate className="contents">
      <FieldGroup className="gap-4">
        <Controller
          name="mode"
          control={control}
          render={({ field }) => (
            <FieldSet>
              <FieldLegend variant="label">Add to</FieldLegend>
              <RadioGroup
                value={field.value}
                onValueChange={(value) => {
                  field.onChange(value)
                  clearErrors()
                }}
                disabled={accepting}
              >
                <Field orientation="horizontal">
                  <RadioGroupItem value="new" id={`${id}-new`} />
                  <FieldLabel htmlFor={`${id}-new`} className="font-normal">
                    <span className="min-w-0 break-words">New list “{transfer.listName}”</span>
                  </FieldLabel>
                </Field>
                <Field orientation="horizontal">
                  <RadioGroupItem value="existing" id={`${id}-existing`} />
                  <FieldLabel htmlFor={`${id}-existing`} className="font-normal">
                    One of your lists
                  </FieldLabel>
                </Field>
              </RadioGroup>
            </FieldSet>
          )}
        />
        {mode === "existing" && (
          <Controller
            name="listId"
            control={control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={`${id}-list`}>List</FieldLabel>
                <Combobox
                  items={lists.map((list) => list.id)}
                  value={field.value || null}
                  onValueChange={(next) => field.onChange(next ?? "")}
                  itemToStringLabel={(listId) => byId.get(listId)?.name ?? ""}
                  disabled={accepting}
                >
                  <ComboboxInput
                    id={`${id}-list`}
                    ref={field.ref}
                    onBlur={field.onBlur}
                    placeholder="Search your lists"
                    aria-invalid={fieldState.invalid}
                    className="w-full"
                  />
                  <ComboboxContent>
                    <ComboboxEmpty>No list with this name.</ComboboxEmpty>
                    <ComboboxList>
                      {(listId: string) => (
                        <ComboboxItem key={listId} value={listId}>
                          <span className="min-w-0 break-words">{byId.get(listId)?.name}</span>
                          <span className="shrink-0 text-muted-foreground">
                            {leadsText(byId.get(listId)?.leadCount ?? 0)}
                          </span>
                        </ComboboxItem>
                      )}
                    </ComboboxList>
                  </ComboboxContent>
                </Combobox>
                {fieldState.error ? (
                  <FieldError errors={[fieldState.error]} />
                ) : (
                  <FieldDescription>
                    The list doesn&apos;t get {transfer.username}&apos;s name or note.
                  </FieldDescription>
                )}
              </Field>
            )}
          />
        )}
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={accepting}>
          Cancel
        </Button>
        <Button type="submit" disabled={accepting}>
          {accepting && <Spinner data-icon="inline-start" />}
          Accept
        </Button>
      </DialogFooter>
    </form>
  )
}
