import { FIELD_MAX, mapRow, type LeadDraft } from "../csv/map-row"
import { cleanUrl } from "../website/normalize"

/**
 * The lead form (Add lead / Edit lead) and the contact fields of the expanded
 * view. Values go through `mapRow`, the same code as the CSV import, so
 * website classification and phone normalization always match.
 */

export const LEAD_FORM_FIELDS = [
  "company",
  "phone",
  "website",
  "booking",
  "type",
  "city",
  "country",
  "google_url",
  "owner_name",
  "email",
  "facebook",
  "instagram",
  "notes",
] as const
export type LeadFormField = (typeof LEAD_FORM_FIELDS)[number]

/** Every field is a string; an empty one means "no value". */
export type LeadFormValues = Record<LeadFormField, string>

export const EMPTY_LEAD_FORM: LeadFormValues = {
  company: "",
  phone: "",
  website: "",
  booking: "",
  type: "",
  city: "",
  country: "",
  google_url: "",
  owner_name: "",
  email: "",
  facebook: "",
  instagram: "",
  notes: "",
}

export const NOTES_MAX = 5000

/** The `leads` columns the form writes. Nothing else is ever touched. */
export type LeadColumns = Pick<
  LeadDraft,
  | "company"
  | "phone"
  | "phone_normalized"
  | "website_url"
  | "website_domain"
  | "website_kind"
  | "booking_url"
  | "type"
  | "city"
  | "country"
  | "google_url"
  | "owner_name"
  | "email"
  | "facebook_url"
  | "instagram_url"
> & { notes: string | null }

export type LeadFormErrors = Partial<Record<LeadFormField, string>>

export type LeadFormResult =
  | { ok: true; columns: LeadColumns }
  | { ok: false; errors: LeadFormErrors }

const MAX_LENGTH: Record<LeadFormField, number> = {
  company: FIELD_MAX.company,
  phone: FIELD_MAX.phone,
  website: FIELD_MAX.url,
  booking: FIELD_MAX.url,
  type: FIELD_MAX.text,
  city: FIELD_MAX.text,
  country: FIELD_MAX.text,
  google_url: FIELD_MAX.url,
  owner_name: FIELD_MAX.ownerName,
  email: FIELD_MAX.email,
  facebook: FIELD_MAX.url,
  instagram: FIELD_MAX.url,
  notes: NOTES_MAX,
}

const LINK_ERROR = "Enter a valid link, like https://example.com."
const EMAIL_ERROR = "Enter a valid email address."

/** Lenient on purpose: something@something.tld, no spaces. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

function stripMailto(value: string): string {
  return value.trim().replace(/^mailto:/i, "").trim()
}

/** Line breaks as `\n`, no blank edges; empty → null. */
export function cleanNotes(value: string): string | null {
  const notes = value.replace(/\r\n?/g, "\n").trim()
  return notes ? notes : null
}

function googleLinkValid(value: string): boolean {
  if (!/^https?:\/\//i.test(value)) return false
  try {
    new URL(value)
    return true
  } catch {
    return false
  }
}

/**
 * Form values → `leads` columns, or one error per bad field. Company is
 * always required; `phoneRequired` is false only when editing a lead that
 * never had a phone.
 */
export function leadFromForm(
  values: LeadFormValues,
  { phoneRequired }: { phoneRequired: boolean },
): LeadFormResult {
  const errors: LeadFormErrors = {}
  const raw = Object.fromEntries(
    LEAD_FORM_FIELDS.map((field) => [field, (values[field] ?? "").trim()]),
  ) as LeadFormValues

  for (const field of LEAD_FORM_FIELDS) {
    if (raw[field].length > MAX_LENGTH[field]) {
      errors[field] = `Use at most ${MAX_LENGTH[field]} characters.`
    }
  }
  if (!raw.company && !errors.company) errors.company = "Enter the company name."
  if (!raw.phone && phoneRequired) errors.phone = "Enter a phone number."

  for (const field of ["website", "booking", "facebook", "instagram"] as const) {
    if (raw[field] && !errors[field] && cleanUrl(raw[field]) === null) {
      errors[field] = LINK_ERROR
    }
  }
  if (raw.google_url && !errors.google_url && !googleLinkValid(raw.google_url)) {
    errors.google_url = "Enter a link that starts with http:// or https://."
  }
  if (raw.email && !errors.email && !EMAIL.test(stripMailto(raw.email))) {
    errors.email = EMAIL_ERROR
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors }

  const { draft } = mapRow(
    {
      name: raw.company,
      phone: raw.phone,
      website: raw.website,
      booking_appointment_link: raw.booking,
      type: raw.type,
      city: raw.city,
      country: raw.country,
      location_link: raw.google_url,
      owner_name: raw.owner_name,
      email: raw.email,
      facebook: raw.facebook,
      instagram: raw.instagram,
    },
    0,
  )

  return {
    ok: true,
    columns: {
      company: draft.company,
      phone: draft.phone,
      phone_normalized: draft.phone_normalized,
      website_url: draft.website_url,
      website_domain: draft.website_domain,
      website_kind: draft.website_kind,
      booking_url: draft.booking_url,
      type: draft.type,
      city: draft.city,
      country: draft.country,
      google_url: draft.google_url,
      owner_name: draft.owner_name,
      email: draft.email,
      facebook_url: draft.facebook_url,
      instagram_url: draft.instagram_url,
      notes: cleanNotes(raw.notes),
    },
  }
}

type FormLead = {
  company: string
  phone: string | null
  website_url: string | null
  booking_url: string | null
  type: string | null
  city: string | null
  country: string | null
  google_url: string | null
  owner_name: string | null
  email: string | null
  facebook_url: string | null
  instagram_url: string | null
  notes: string | null
}

/**
 * A lead as form values. A booking link that is the website itself (a
 * website on a booking platform) is shown only under Website, so clearing
 * Website clears both.
 */
export function leadToForm(lead: FormLead): LeadFormValues {
  return {
    company: lead.company,
    phone: lead.phone ?? "",
    website: lead.website_url ?? "",
    booking: lead.booking_url === lead.website_url ? "" : (lead.booking_url ?? ""),
    type: lead.type ?? "",
    city: lead.city ?? "",
    country: lead.country ?? "",
    google_url: lead.google_url ?? "",
    owner_name: lead.owner_name ?? "",
    email: lead.email ?? "",
    facebook: lead.facebook_url ?? "",
    instagram: lead.instagram_url ?? "",
    notes: lead.notes ?? "",
  }
}

/** The fields the expanded view edits in place. */
export const CONTACT_FIELDS = [
  "owner_name",
  "email",
  "facebook_url",
  "instagram_url",
] as const
export type ContactField = (typeof CONTACT_FIELDS)[number]

export type ContactPatch = Partial<Record<ContactField, string | null>>

export type ContactResult =
  | { ok: true; value: string | null }
  | { ok: false; error: string }

/** One contact value as it is stored; empty → null. */
export function cleanContactField(field: ContactField, raw: string): ContactResult {
  const value = raw.trim()
  if (!value) return { ok: true, value: null }

  switch (field) {
    case "owner_name": {
      const name = value.replace(/\s+/g, " ")
      return name.length > FIELD_MAX.ownerName
        ? { ok: false, error: `Use at most ${FIELD_MAX.ownerName} characters.` }
        : { ok: true, value: name }
    }
    case "email": {
      const email = stripMailto(value)
      if (email.length > FIELD_MAX.email) {
        return { ok: false, error: `Use at most ${FIELD_MAX.email} characters.` }
      }
      return EMAIL.test(email)
        ? { ok: true, value: email }
        : { ok: false, error: EMAIL_ERROR }
    }
    default: {
      const url = cleanUrl(value)
      return url && url.length <= FIELD_MAX.url
        ? { ok: true, value: url }
        : { ok: false, error: LINK_ERROR }
    }
  }
}
