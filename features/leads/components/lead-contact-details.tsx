"use client"

import { RiExternalLinkLine, RiMailSendLine } from "@remixicon/react"
import { useId, useState } from "react"

import { NoData } from "@/components/no-data"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { ActionResult } from "@/lib/action-result"
import type { ContactField } from "@/lib/leads/form"

import type { LeadRow } from "../queries"
import { DetailLink } from "./detail-link"

export type SaveContact = (
  id: string,
  patch: Partial<Record<ContactField, string>>,
) => Promise<ActionResult<Partial<Record<ContactField, string | null>>>>

const FIELDS: { field: ContactField; label: string; type: "text" | "email" | "url" }[] = [
  { field: "owner_name", label: "Owner name", type: "text" },
  { field: "email", label: "Email", type: "email" },
  { field: "facebook_url", label: "Facebook", type: "url" },
  { field: "instagram_url", label: "Instagram", type: "url" },
]

/** Only http(s) links are opened; everything stored passed `cleanUrl`. */
function openHref(field: ContactField, value: string | null): string | null {
  if (!value) return null
  if (field === "email") return `mailto:${value}`
  if (field === "facebook_url" || field === "instagram_url") {
    return /^https?:\/\//i.test(value) ? value : null
  }
  return null
}

/** Owner name, email, Facebook and Instagram, saved when a field loses focus. */
export function LeadContactDetails({
  lead,
  onSave,
}: {
  lead: LeadRow
  onSave: SaveContact
}) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-medium">Contact details</h3>
      {FIELDS.map(({ field, label, type }) => (
        <ContactInput
          key={field}
          leadId={lead.id}
          field={field}
          label={label}
          type={type}
          stored={lead[field]}
          onSave={onSave}
        />
      ))}
    </div>
  )
}

/** The same details as text, for a lead that can't be changed now. */
export function LeadContactText({ lead }: { lead: LeadRow }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-medium">Contact details</h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-sm">
        {FIELDS.map(({ field, label }) => {
          const value = lead[field]
          return (
            <div key={field} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="min-w-0 break-words">
                {value ? (
                  <DetailLink href={openHref(field, value)}>{value}</DetailLink>
                ) : (
                  <NoData />
                )}
              </dd>
            </div>
          )
        })}
      </dl>
    </div>
  )
}

function ContactInput({
  leadId,
  field,
  label,
  type,
  stored,
  onSave,
}: {
  leadId: string
  field: ContactField
  label: string
  type: "text" | "email" | "url"
  stored: string | null
  onSave: SaveContact
}) {
  const id = useId()
  const [text, setText] = useState(stored ?? "")
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  // The value last stored, to tell whether blur has anything to save.
  const [savedValue, setSavedValue] = useState(stored ?? "")

  // Changed elsewhere (the status pop-up fills an empty email, say): take it
  // over, unless something is being typed or saved here.
  const [seen, setSeen] = useState(stored)
  if (seen !== stored) {
    setSeen(stored)
    if (!saving && text.trim() === savedValue.trim()) {
      setText(stored ?? "")
      setSavedValue(stored ?? "")
    }
  }

  async function save() {
    if (saving || text.trim() === savedValue.trim()) return
    setSaving(true)
    setError(null)
    try {
      const result = await onSave(leadId, { [field]: text })
      if (result.ok) {
        const value = result.data[field] ?? ""
        setText(value)
        setSavedValue(value)
      } else {
        setError(result.error)
      }
    } catch {
      setError("Couldn't save. Try again.")
    } finally {
      setSaving(false)
    }
  }

  const href = openHref(field, savedValue || null)

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <div className="flex items-center gap-1">
        <Input
          id={id}
          // `url` and `email` types would block blur-saving odd values in some browsers.
          type="text"
          inputMode={type === "email" ? "email" : type === "url" ? "url" : "text"}
          autoComplete="off"
          value={text}
          disabled={saving}
          aria-invalid={error !== null}
          aria-describedby={error ? `${id}-error` : undefined}
          placeholder="No data"
          onChange={(e) => {
            setText(e.target.value)
            setError(null)
          }}
          onBlur={() => void save()}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur()
          }}
        />
        {href && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={field === "email" ? `Email ${savedValue}` : `Open ${label}`}
            title={field === "email" ? "Write an email" : "Open link"}
            render={
              <a
                href={href}
                {...(field === "email"
                  ? {}
                  : { target: "_blank", rel: "noopener noreferrer" })}
              />
            }
            nativeButton={false}
          >
            {field === "email" ? <RiMailSendLine aria-hidden /> : <RiExternalLinkLine aria-hidden />}
          </Button>
        )}
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
