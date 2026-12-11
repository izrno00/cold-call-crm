import { LEAD_STATUS_LABEL } from "../status"
import type { Tables } from "../supabase/database.types"
import {
  EXPORT_EXTRA_COLUMNS,
  TEMPLATE_COLUMNS,
  type ExportExtraColumn,
  type TemplateColumn,
} from "./columns"
import { toCsv, type CsvValue } from "./write"

/** The lead columns the export reads. */
export type ExportLead = Pick<
  Tables<"leads">,
  | "company"
  | "phone"
  | "website_url"
  | "booking_url"
  | "type"
  | "city"
  | "country"
  | "google_url"
  | "place_id"
  | "working_hours"
  | "google_rating"
  | "google_reviews"
  | "owner_name"
  | "email"
  | "facebook_url"
  | "instagram_url"
  | "status"
  | "notes"
  | "call_count"
  | "callback_at"
  | "demo_link"
  | "agreed_price"
>

export const EXPORT_LEAD_SELECT =
  "company, phone, website_url, booking_url, type, city, country, google_url, place_id, working_hours, google_rating, google_reviews, owner_name, email, facebook_url, instagram_url, status, notes, call_count, callback_at, demo_link, agreed_price"

export const EXPORT_COLUMNS: readonly (TemplateColumn | ExportExtraColumn)[] = [
  ...TEMPLATE_COLUMNS,
  ...EXPORT_EXTRA_COLUMNS,
]

/** Extra first column when several lists go into one file. */
export const LIST_COLUMN = "list"

function parts(at: Date, timeZone: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const p of new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at)) {
    out[p.type] = p.value
  }
  return out
}

/** `2026-12-11` in the given timezone. */
export function formatLocalDate(at: Date, timeZone: string): string {
  const p = parts(at, timeZone)
  return `${p.year}-${p.month}-${p.day}`
}

/** `2026-12-11 14:30` in the given timezone; `null` stays `null`. */
export function formatLocalDateTime(
  iso: string | null,
  timeZone: string,
): string | null {
  if (!iso) return null
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return null
  const p = parts(at, timeZone)
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`
}

/**
 * One lead as an export row: the template columns (so the file re-imports)
 * plus the export-only ones. `country_code` and `business_status` aren't
 * stored, so they stay empty. Numbers get decimal commas in `toCsv`.
 */
export function leadToExportRow(
  lead: ExportLead,
  timeZone: string,
): Record<TemplateColumn | ExportExtraColumn, CsvValue> {
  return {
    name: lead.company,
    phone: lead.phone,
    website: lead.website_url,
    booking_appointment_link: lead.booking_url,
    type: lead.type,
    city: lead.city,
    country: lead.country,
    country_code: null,
    location_link: lead.google_url,
    place_id: lead.place_id,
    working_hours: lead.working_hours,
    rating: lead.google_rating,
    reviews: lead.google_reviews,
    business_status: null,
    owner_name: lead.owner_name,
    email: lead.email,
    facebook: lead.facebook_url,
    instagram: lead.instagram_url,
    status: LEAD_STATUS_LABEL[lead.status],
    notes: lead.notes,
    call_count: lead.call_count,
    callback_at: formatLocalDateTime(lead.callback_at, timeZone),
    demo_link: lead.demo_link,
    agreed_price: lead.agreed_price,
  }
}

export type ExportList = { name: string; leads: readonly ExportLead[] }

/** The CSV for one list, or for several with a leading `list` column. */
export function buildExportCsv(
  lists: readonly ExportList[],
  timeZone: string,
): string {
  if (lists.length === 1) {
    return toCsv(
      EXPORT_COLUMNS,
      lists[0].leads.map((lead) => leadToExportRow(lead, timeZone)),
    )
  }
  const rows = lists.flatMap((list) =>
    list.leads.map((lead) => ({
      [LIST_COLUMN]: list.name,
      ...leadToExportRow(lead, timeZone),
    })),
  )
  return toCsv([LIST_COLUMN, ...EXPORT_COLUMNS], rows)
}

const NAME_MAX = 80

/**
 * A list name made safe for a file name: no path or reserved characters,
 * no control characters, single spaces, no leading/trailing dots. Keeps
 * diacritics (the header also carries an ASCII fallback).
 */
export function safeFileName(name: string): string {
  const cleaned = name
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX)
    .replace(/^[.\s]+|[.\s]+$/g, "")
  return cleaned || "list"
}

/** `Osijek salons-2026-12-11.csv`, or `callscan-export-2026-12-11.csv` for several lists. */
export function exportFileName(
  listNames: readonly string[],
  at: Date,
  timeZone: string,
): string {
  const date = formatLocalDate(at, timeZone)
  return listNames.length === 1
    ? `${safeFileName(listNames[0])}-${date}.csv`
    : `callscan-export-${date}.csv`
}

/** ASCII-only version of a file name for the plain `filename=` parameter. */
export function asciiFileName(fileName: string): string {
  return fileName
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/["\\]/g, "_")
}

/** `attachment; filename="…"; filename*=UTF-8''…` (RFC 6266 / 5987). */
export function contentDisposition(fileName: string): string {
  const encoded = encodeURIComponent(fileName).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  )
  return `attachment; filename="${asciiFileName(fileName)}"; filename*=UTF-8''${encoded}`
}
