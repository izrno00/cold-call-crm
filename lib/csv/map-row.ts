import type { Enums } from "../supabase/database.types"
import { parseWorkingHours, type WorkingHours } from "../hours"
import { normalizePhone } from "../phone"
import { classifyWebsite } from "../website/classify"
import { cleanUrl } from "../website/normalize"
import type { RawRow } from "./columns"
import { parseCount, parseDecimal } from "./numbers"

export type SkipReason = "no_name" | "no_phone" | "closed"

/** The insertable template fields of a lead (snake_case, as in `leads`). */
export type LeadDraft = {
  rowNumber: number
  company: string
  phone: string | null
  phone_normalized: string | null
  website_url: string | null
  website_domain: string | null
  website_kind: Enums<"website_kind">
  booking_url: string | null
  type: string | null
  city: string | null
  country: string | null
  google_url: string | null
  place_id: string | null
  owner_name: string | null
  email: string | null
  facebook_url: string | null
  instagram_url: string | null
  working_hours: WorkingHours | null
  google_rating: number | null
  google_reviews: number | null
}

export type MappedRow = {
  draft: LeadDraft
  skip: SkipReason | null
  /** Set when `skip` is `closed`, for the "Closed temporarily" label. */
  closed: "temporarily" | "permanently" | null
}

export const FIELD_MAX = {
  company: 200,
  phone: 50,
  text: 100,
  ownerName: 200,
  email: 320,
  placeId: 300,
  url: 2048,
} as const

/** Trims, collapses inner whitespace and caps the length; `""` → `null`. */
function text(raw: string | undefined, max: number): string | null {
  const value = raw?.replace(/\s+/g, " ").trim().slice(0, max).trim()
  return value ? value : null
}

function fitUrl(value: string | null): string | null {
  return value && value.length <= FIELD_MAX.url ? value : null
}

function url(raw: string | undefined): string | null {
  return fitUrl(cleanUrl(raw))
}

/** Google Maps links are kept as they are (no decoding), if they're http(s). */
function googleUrl(raw: string | undefined): string | null {
  const value = raw?.trim()
  if (!value || value.length > FIELD_MAX.url) return null
  if (!/^https?:\/\//i.test(value)) return null
  try {
    new URL(value)
    return value
  } catch {
    return null
  }
}

function rating(raw: string | undefined): number | null {
  const value = parseDecimal(raw)
  if (value === null || value < 0 || value > 5) return null
  return Math.round(value * 10) / 10
}

function email(raw: string | undefined): string | null {
  return text(raw?.replace(/^mailto:/i, ""), FIELD_MAX.email)
}

function closedStatus(raw: string | undefined): MappedRow["closed"] {
  const status = raw?.trim().toUpperCase()
  if (status === "CLOSED_TEMPORARILY") return "temporarily"
  if (status === "CLOSED_PERMANENTLY") return "permanently"
  return null
}

/**
 * Maps one CSV row to a lead draft plus a skip reason (`no_name`,
 * `no_phone`, `closed`, in that order of precedence). Deterministic: the
 * server runs it again on the rows the browser sends.
 */
export function mapRow(raw: RawRow, rowNumber: number): MappedRow {
  const phone = text(raw.phone, FIELD_MAX.phone)
  const site = classifyWebsite({
    website: raw.website,
    booking: raw.booking_appointment_link,
  })

  const draft: LeadDraft = {
    rowNumber,
    company: text(raw.name, FIELD_MAX.company) ?? "",
    phone,
    phone_normalized: normalizePhone(phone, raw.country_code || raw.country),
    website_url: fitUrl(site.websiteUrl),
    website_domain: site.websiteDomain,
    website_kind: site.websiteKind,
    booking_url: fitUrl(site.bookingUrl),
    type: text(raw.type, FIELD_MAX.text),
    city: text(raw.city, FIELD_MAX.text),
    country: text(raw.country, FIELD_MAX.text),
    google_url: googleUrl(raw.location_link),
    place_id: text(raw.place_id, FIELD_MAX.placeId),
    owner_name: text(raw.owner_name, FIELD_MAX.ownerName),
    email: email(raw.email),
    // Explicit columns win over links found in website/booking.
    facebook_url: url(raw.facebook) ?? fitUrl(site.facebookUrl),
    instagram_url: url(raw.instagram) ?? fitUrl(site.instagramUrl),
    working_hours: parseWorkingHours(
      raw.working_hours,
      raw.working_hours_csv_compatible,
    ),
    google_rating: rating(raw.rating),
    google_reviews: parseCount(raw.reviews),
  }

  const closed = closedStatus(raw.business_status)
  const skip: SkipReason | null = !draft.company
    ? "no_name"
    : !phone
      ? "no_phone"
      : closed
        ? "closed"
        : null

  return { draft, skip, closed: skip === "closed" ? closed : null }
}
