import { RiMapPinLine } from "@remixicon/react"

import { NoData } from "@/components/no-data"
import { Button } from "@/components/ui/button"

import type { LeadRow } from "../queries"

/** Field contents shared by the table and the cards. */

export function FieldText({ value }: { value: string | null }) {
  return value ? <>{value}</> : <NoData />
}

/** Opens the dialer. Cards only: on desktop the number is plain text. */
export function PhoneLink({ phone }: { phone: string | null }) {
  if (!phone) return <NoData />
  return (
    <a
      href={`tel:${phone.replace(/[^\d+]/g, "")}`}
      className="w-fit font-medium underline underline-offset-4"
    >
      {phone}
    </a>
  )
}

/** The number as a dialer link on phones and as plain text from `md` up. */
export function ResponsivePhone({ phone }: { phone: string | null }) {
  return (
    <>
      <div className="md:hidden">
        <PhoneLink phone={phone} />
      </div>
      <div className="hidden tabular-nums md:block">
        <FieldText value={phone} />
      </div>
    </>
  )
}

/** The Google Maps link, or a muted icon when the lead has none. */
export function GoogleLink({
  lead,
}: {
  lead: Pick<LeadRow, "company" | "google_url">
}) {
  if (!lead.google_url) {
    return (
      <span
        role="img"
        aria-label="No Google link"
        title="No Google link"
        className="flex size-8 shrink-0 items-center justify-center text-muted-foreground/40"
      >
        <RiMapPinLine aria-hidden className="size-4" />
      </span>
    )
  }
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      title="Open in Google Maps"
      aria-label={`Open ${lead.company} in Google Maps`}
      render={<a href={lead.google_url} target="_blank" rel="noopener noreferrer" />}
      nativeButton={false}
    >
      <RiMapPinLine aria-hidden />
    </Button>
  )
}

/**
 * A click on a link, button, field or checkbox is that control's own. Only a
 * click on the plain row expands it, and not when the user is selecting text.
 */
export function isInteractiveTarget(target: EventTarget): boolean {
  if (typeof window !== "undefined" && window.getSelection()?.toString()) return true
  return (
    target instanceof Element &&
    target.closest(
      "a, button, input, textarea, select, label, [role=checkbox], [role=menuitem], [role=button]"
    ) !== null
  )
}
