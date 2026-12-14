"use client"

import { useState } from "react"

import { ResponsiveDialog } from "@/components/responsive-dialog"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import {
  cleanNotes,
  NOTES_MAX,
} from "@/lib/leads/form"
import {
  defaultDemoChannel,
  demoContactDefault,
  parseDemoLink,
  parsePrice,
  type StatusPick,
} from "@/lib/leads/status-pick"
import {
  LEAD_STATUS_LABEL,
  LOST_REASON_LABEL,
  LOST_REASONS,
  type DemoChannel,
  type LostReason,
  type PopupStatus,
} from "@/lib/status"
import {
  ceilToMinutes,
  isNotInFuture,
  localToUtc,
  toLocalDateTime,
  type LocalDateTime,
} from "@/lib/time"

import type { LeadFields } from "../queries"
import { CallLaterFields } from "./call-later-fields"
import { DemoContactFields, PriceField } from "./demo-contact-fields"
import { DemoSentFields } from "./demo-sent-fields"
import type { StatusPopup } from "./use-status-picker"

const HINT: Record<PopupStatus, string> = {
  call_later: "When should we call back?",
  demo_awaiting: "The lead agreed to a demo. Where should it be sent?",
  demo_sent: "Paste the demo's link. A follow-up call is due in 2 days.",
  pending_payment: "The lead agreed to buy. Where is the demo sent, and for how much?",
  lost: "Why did we lose it? You can skip this.",
}

/**
 * The pop-up for Call later, Demo awaiting, Demo sent, Pending payment and Lost
 * (PRD §4.1). It shows the lead's note, so one step covers the whole call. Closing
 * it without saving changes nothing and counts no call. Save waits for the
 * server, so an error shows here and what was typed isn't lost. `hideNote` is
 * for the admin on a caller's lead, whose note is the caller's (PRD §9.4).
 */
export function StatusDialog({
  popup,
  timezone,
  hideNote = false,
  busy,
  onClose,
  onSubmit,
}: {
  popup: StatusPopup | null
  timezone: string
  hideNote?: boolean
  /** The lead's status is being saved: the pop-up can't be closed meanwhile. */
  busy: boolean
  onClose: () => void
  onSubmit: (pick: StatusPick) => Promise<string | null>
}) {
  return (
    <ResponsiveDialog
      open={popup?.open ?? false}
      onOpenChange={(open) => {
        if (!open && !busy) onClose()
      }}
      title={popup ? LEAD_STATUS_LABEL[popup.status] : ""}
      description={popup ? `${popup.lead.company} · ${HINT[popup.status]}` : undefined}
      className="sm:max-w-lg"
    >
      {popup?.open && (
        <StatusForm
          key={`${popup.lead.id}:${popup.status}`}
          lead={popup.lead}
          status={popup.status}
          timezone={timezone}
          hideNote={hideNote}
          busy={busy}
          onCancel={onClose}
          onSubmit={onSubmit}
        />
      )}
    </ResponsiveDialog>
  )
}

/** The field a message belongs to, to mark it invalid. */
type FormError = { field: "time" | "contact" | "link" | "price" | null; message: string }

function StatusForm({
  lead,
  status,
  timezone,
  hideNote,
  busy,
  onCancel,
  onSubmit,
}: {
  lead: LeadFields
  status: PopupStatus
  timezone: string
  hideNote: boolean
  busy: boolean
  onCancel: () => void
  onSubmit: (pick: StatusPick) => Promise<string | null>
}) {
  const [error, setError] = useState<FormError | null>(null)
  const [notes, setNotes] = useState(lead.notes ?? "")

  const [when, setWhen] = useState<LocalDateTime>(() =>
    // Now, rounded up to 15 minutes and at least a minute ahead.
    toLocalDateTime(ceilToMinutes(new Date(Date.now() + 60_000), 15), timezone),
  )

  const [channel, setChannel] = useState<DemoChannel>(() => defaultDemoChannel(lead))
  const [contact, setContact] = useState(() => demoContactDefault(defaultDemoChannel(lead), lead))
  const [contactTyped, setContactTyped] = useState(false)
  // Sending again starts from the link and note of the last time.
  const [link, setLink] = useState(lead.demo_link ?? "")
  const [demoNote, setDemoNote] = useState(lead.demo_note ?? "")
  const [price, setPrice] = useState(() =>
    lead.agreed_price === null ? "" : String(lead.agreed_price).replace(".", ","),
  )

  /** The note, only if it was changed here. */
  function changedNotes(): { notes?: string } {
    return cleanNotes(notes) === lead.notes ? {} : { notes }
  }

  function changeChannel(next: DemoChannel) {
    setChannel(next)
    // Keep what was typed, unless the field is still the pre-filled one or empty.
    if (!contactTyped || !contact.trim()) {
      setContact(demoContactDefault(next, lead))
      setContactTyped(false)
    }
  }

  function buildPick(reason: LostReason | null): StatusPick | FormError {
    switch (status) {
      case "call_later": {
        if (isNotInFuture(when, new Date(), timezone)) {
          return { field: "time", message: "Pick a date and time in the future." }
        }
        // `isNotInFuture` passed, so the date and time are valid.
        const callbackAt = localToUtc(when, timezone)!.toISOString()
        return { status, callbackAt, ...changedNotes() }
      }
      case "demo_awaiting":
      case "pending_payment": {
        if (!contact.trim()) {
          return { field: "contact", message: "Enter where to send the demo." }
        }
        if (status === "demo_awaiting") {
          return { status, channel, contact: contact.trim(), ...changedNotes() }
        }
        const parsed = parsePrice(price)
        if (!parsed.ok) return { field: "price", message: parsed.error }
        return {
          status,
          channel,
          contact: contact.trim(),
          price: parsed.value,
          ...changedNotes(),
        }
      }
      case "demo_sent": {
        const parsed = parseDemoLink(link)
        if (!parsed.ok) return { field: "link", message: parsed.error }
        return { status, link: parsed.value, demoNote, ...changedNotes() }
      }
      case "lost":
        return { status, reason, ...changedNotes() }
    }
  }

  const [saving, setSaving] = useState(false)
  async function save(reason: LostReason | null = null) {
    const pick = buildPick(reason)
    if ("message" in pick) {
      setError(pick)
      return
    }
    setError(null)
    setSaving(true)
    const message = await onSubmit(pick)
    // On success the dialog closes and this form is gone.
    setSaving(false)
    if (message) setError({ field: null, message })
  }

  const working = saving || busy

  return (
    <form
      noValidate
      className="contents"
      onSubmit={(event) => {
        event.preventDefault()
        if (status !== "lost") void save()
      }}
    >
      <FieldGroup className="gap-4">
        {status === "call_later" && (
          <CallLaterFields
            value={when}
            timezone={timezone}
            onChange={(value) => {
              setWhen(value)
              setError(null)
            }}
          />
        )}
        {(status === "demo_awaiting" || status === "pending_payment") && (
          <DemoContactFields
            channel={channel}
            contact={contact}
            invalid={error?.field === "contact"}
            onChannelChange={changeChannel}
            onContactChange={(value) => {
              setContact(value)
              setContactTyped(true)
              setError(null)
            }}
          />
        )}
        {status === "demo_sent" && (
          <DemoSentFields
            link={link}
            note={demoNote}
            invalid={error?.field === "link"}
            onLinkChange={(value) => {
              setLink(value)
              setError(null)
            }}
            onNoteChange={setDemoNote}
          />
        )}
        {status === "pending_payment" && (
          <PriceField
            value={price}
            invalid={error?.field === "price"}
            onChange={(value) => {
              setPrice(value)
              setError(null)
            }}
          />
        )}
        {!hideNote && (
          <Field>
            <FieldLabel htmlFor="status-note">
              {status === "demo_sent" ? "Lead note" : "Note"}
            </FieldLabel>
            <Textarea
              id="status-note"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              maxLength={NOTES_MAX}
              className="min-h-20 max-h-48"
              placeholder={
                status === "demo_sent" ? "Add a note about the lead" : "Add a note about the call"
              }
            />
          </Field>
        )}
        {status === "lost" && (
          <Field>
            <FieldLabel id="lost-reason-label">Reason</FieldLabel>
            <div
              role="group"
              aria-labelledby="lost-reason-label"
              className="grid gap-2 sm:grid-cols-2"
            >
              {LOST_REASONS.map((reason) => (
                <Button
                  key={reason}
                  type="button"
                  variant="outline"
                  disabled={working}
                  onClick={() => void save(reason)}
                >
                  {LOST_REASON_LABEL[reason]}
                </Button>
              ))}
            </div>
          </Field>
        )}
        {error && <FieldError role="alert">{error.message}</FieldError>}
      </FieldGroup>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={working}>
          Cancel
        </Button>
        {status === "lost" ? (
          <Button type="button" variant="secondary" disabled={working} onClick={() => void save(null)}>
            {working && <Spinner data-icon="inline-start" />}
            Skip
          </Button>
        ) : (
          <Button type="submit" disabled={working}>
            {working && <Spinner data-icon="inline-start" />}
            Save
          </Button>
        )}
      </DialogFooter>
    </form>
  )
}
