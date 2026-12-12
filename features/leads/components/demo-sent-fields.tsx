"use client"

import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { DEMO_NOTE_MAX } from "@/lib/leads/status-pick"

/** Demo sent: the link, and a note for whoever makes the follow-up call. */
export function DemoSentFields({
  link,
  note,
  invalid,
  onLinkChange,
  onNoteChange,
}: {
  link: string
  note: string
  invalid?: boolean
  onLinkChange: (link: string) => void
  onNoteChange: (note: string) => void
}) {
  return (
    <>
      <Field data-invalid={invalid}>
        <FieldLabel htmlFor="demo-link">Demo link</FieldLabel>
        <Input
          id="demo-link"
          type="url"
          inputMode="url"
          value={link}
          placeholder="https://"
          onChange={(event) => onLinkChange(event.target.value)}
          autoComplete="off"
          aria-invalid={invalid}
          aria-required
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="demo-note">Note for the caller (optional)</FieldLabel>
        <Textarea
          id="demo-note"
          value={note}
          onChange={(event) => onNoteChange(event.target.value)}
          rows={2}
          maxLength={DEMO_NOTE_MAX}
          className="min-h-16 max-h-40"
          placeholder="What to mention on the follow-up call"
        />
      </Field>
    </>
  )
}
