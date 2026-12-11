/**
 * CSV columns the import reads (PRD §7.2). The Outscraper export and the
 * app's own template/export share these names. Header matching is
 * case-insensitive and ignores surrounding spaces; other columns are ignored.
 */
export const TEMPLATE_COLUMNS = [
  "name",
  "phone",
  "website",
  "booking_appointment_link",
  "type",
  "city",
  "country",
  "country_code",
  "location_link",
  "place_id",
  "working_hours",
  "rating",
  "reviews",
  "business_status",
  "owner_name",
  "email",
  "facebook",
  "instagram",
] as const

/** Written by the export only. Ignored on import: imported leads are always New. */
export const EXPORT_EXTRA_COLUMNS = [
  "status",
  "notes",
  "call_count",
  "callback_at",
  "demo_link",
  "agreed_price",
] as const

export const REQUIRED_COLUMNS = ["name", "phone"] as const

/** Read only as the fallback for `working_hours`. */
export const HOURS_FALLBACK_COLUMN = "working_hours_csv_compatible"

export type TemplateColumn = (typeof TEMPLATE_COLUMNS)[number]
export type ExportExtraColumn = (typeof EXPORT_EXTRA_COLUMNS)[number]

/** Columns kept from a parsed file. */
export const IMPORT_COLUMNS: readonly string[] = [
  ...TEMPLATE_COLUMNS,
  HOURS_FALLBACK_COLUMN,
]

export type ImportColumn = TemplateColumn | typeof HOURS_FALLBACK_COLUMN

/** One data row: the import columns present in the file, as raw strings. */
export type RawRow = Partial<Record<ImportColumn, string>>

/** `" Name "` → `"name"`. */
export function normalizeHeader(header: string): string {
  return header.replace(/^﻿/, "").trim().toLowerCase()
}
