"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { RiErrorWarningLine } from "@remixicon/react"
import { useState, useTransition } from "react"
import { Controller, useForm, useWatch, type Control } from "react-hook-form"

import { ResponsiveDialog } from "@/components/responsive-dialog"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import {
  EMPTY_LEAD_FORM,
  LEAD_FORM_FIELDS,
  leadToForm,
  NOTES_MAX,
  type LeadFormField,
  type LeadFormValues,
} from "@/lib/leads/form"

import {
  addLead,
  updateLead,
  type DuplicateMatch,
  type SaveLeadResult,
} from "../actions"
import type { LeadRow } from "../queries"
import { leadFormSchema } from "../schemas"

export type LeadFormMode =
  | { type: "add"; listId: string }
  | { type: "edit"; lead: LeadRow }

/** What a save returned, for the caller to react to. */
export type LeadSaved =
  | { type: "add"; id: string; phone: string | null }
  | { type: "edit"; lead: LeadRow }

type FieldProps = {
  control: Control<LeadFormValues>
  name: LeadFormField
  label: string
  placeholder?: string
  required?: boolean
  type?: "text" | "tel" | "email" | "url"
  autoComplete?: string
  className?: string
}

function TextField({
  control,
  name,
  label,
  placeholder,
  required,
  type = "text",
  autoComplete = "off",
  className,
}: FieldProps) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid} className={className}>
          <FieldLabel htmlFor={`lead-${name}`}>
            {label}
            {required && <span aria-hidden> *</span>}
          </FieldLabel>
          <Input
            {...field}
            id={`lead-${name}`}
            type={type}
            autoComplete={autoComplete}
            placeholder={placeholder}
            aria-required={required}
            aria-invalid={fieldState.invalid}
          />
          {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
        </Field>
      )}
    />
  )
}

/** Add lead and Edit lead (PRD §7.3): the same form, mounted only while open. */
export function LeadFormDialog({
  mode,
  open,
  onOpenChange,
  onSaved,
}: {
  mode: LeadFormMode
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: (saved: LeadSaved) => void
}) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={mode.type === "add" ? "Add lead" : "Edit lead"}
      description={
        mode.type === "add"
          ? "Company and phone are required."
          : "Opening hours and rating come from the import and can't be edited."
      }
      className="sm:max-w-2xl"
    >
      {open && (
        <LeadForm
          mode={mode}
          onCancel={() => onOpenChange(false)}
          onSaved={(saved) => {
            onOpenChange(false)
            onSaved(saved)
          }}
        />
      )}
    </ResponsiveDialog>
  )
}

function LeadForm({
  mode,
  onCancel,
  onSaved,
}: {
  mode: LeadFormMode
  onCancel: () => void
  onSaved: (saved: LeadSaved) => void
}) {
  const [pending, startTransition] = useTransition()
  // The match is tied to the phone it was found for, so editing the phone
  // clears the notice.
  const [duplicate, setDuplicate] = useState<{ phone: string; match: DuplicateMatch } | null>(
    null,
  )
  const [formError, setFormError] = useState<string | null>(null)

  const editing = mode.type === "edit"
  const phoneRequired = mode.type === "add" || Boolean(mode.lead.phone)
  const form = useForm<LeadFormValues>({
    resolver: zodResolver(leadFormSchema({ phoneRequired })),
    defaultValues: mode.type === "edit" ? leadToForm(mode.lead) : EMPTY_LEAD_FORM,
  })
  const phone = useWatch({ control: form.control, name: "phone" })
  const shownDuplicate = duplicate && duplicate.phone === phone ? duplicate.match : null

  function save(allowDuplicate: boolean) {
    return form.handleSubmit((values) => {
      setFormError(null)
      startTransition(async () => {
        let result: SaveLeadResult<{ id: string; phone: string | null } | LeadRow>
        try {
          result =
            mode.type === "add"
              ? await addLead(mode.listId, values, { allowDuplicate })
              : await updateLead(mode.lead.id, values, { allowDuplicate })
        } catch {
          setFormError("Couldn't save the lead. Try again.")
          return
        }

        if (result.ok) {
          onSaved(
            mode.type === "add"
              ? { type: "add", ...(result.data as { id: string; phone: string | null }) }
              : { type: "edit", lead: result.data as LeadRow },
          )
        } else if (result.duplicate) {
          setDuplicate({ phone: values.phone, match: result.duplicate })
        } else if (result.field && (LEAD_FORM_FIELDS as readonly string[]).includes(result.field)) {
          form.setError(result.field as LeadFormField, { message: result.error })
        } else {
          setFormError(result.error)
        }
      })
    })
  }

  const { control } = form

  return (
    <form onSubmit={save(false)} noValidate className="contents">
      <FieldGroup className="gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField control={control} name="company" label="Company" required />
          <TextField
            control={control}
            name="phone"
            label="Phone"
            type="tel"
            autoComplete="tel"
            required={phoneRequired}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField control={control} name="website" label="Website" placeholder="example.com" />
          <TextField control={control} name="booking" label="Booking link" />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField control={control} name="type" label="Type" />
          <TextField control={control} name="city" label="City" />
          <TextField control={control} name="country" label="Country" />
        </div>
        <TextField control={control} name="google_url" label="Google Maps link" />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField control={control} name="owner_name" label="Owner name" />
          <TextField
            control={control}
            name="email"
            label="Email"
            type="email"
            autoComplete="email"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField control={control} name="facebook" label="Facebook" />
          <TextField control={control} name="instagram" label="Instagram" />
        </div>
        <Controller
          name="notes"
          control={control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="lead-notes">Notes</FieldLabel>
              <Textarea
                {...field}
                id="lead-notes"
                rows={3}
                maxLength={NOTES_MAX}
                className="min-h-20 max-h-48"
                aria-invalid={fieldState.invalid}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
      </FieldGroup>

      {shownDuplicate && (
        <Alert>
          <RiErrorWarningLine aria-hidden />
          <AlertTitle>
            Already in {shownDuplicate.listName} of {shownDuplicate.username}
          </AlertTitle>
          <AlertDescription>
            A lead with this phone number exists.{" "}
            {editing ? "Save it anyway if it's a different business." : "Add it anyway if it's a different business."}
          </AlertDescription>
        </Alert>
      )}
      {formError && <FieldError>{formError}</FieldError>}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        {shownDuplicate ? (
          <Button type="button" onClick={save(true)} disabled={pending}>
            {pending && <Spinner data-icon="inline-start" />}
            {editing ? "Save anyway" : "Add anyway"}
          </Button>
        ) : (
          <Button type="submit" disabled={pending}>
            {pending && <Spinner data-icon="inline-start" />}
            {editing ? "Save" : "Add lead"}
          </Button>
        )}
      </DialogFooter>
    </form>
  )
}
