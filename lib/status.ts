import { Constants, type Enums } from "./supabase/database.types"

export type LeadStatus = Enums<"lead_status">
export type WebsiteKind = Enums<"website_kind">

/** Statuses in the order they appear in the status dropdown (PRD §4.1). */
export const LEAD_STATUSES: readonly LeadStatus[] =
  Constants.public.Enums.lead_status

export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = {
  new: "New",
  no_answer: "No answer",
  call_later: "Call later",
  demo_awaiting: "Demo awaiting",
  demo_sent: "Demo sent",
  pending_payment: "Pending payment",
  sold: "Sold",
  lost: "Lost",
}

/** Only the admin can set these (PRD §2, §4.1). */
export const ADMIN_ONLY_STATUSES: ReadonlySet<LeadStatus> = new Set([
  "demo_sent",
  "sold",
])

/** Count as a "positive answer" on the dashboard (PRD §4.1). */
export const POSITIVE_STATUSES: ReadonlySet<LeadStatus> = new Set([
  "demo_awaiting",
  "pending_payment",
])

export const WEBSITE_KINDS: readonly WebsiteKind[] =
  Constants.public.Enums.website_kind

export const WEBSITE_KIND_LABEL: Record<WebsiteKind, string> = {
  web: "Web",
  social: "Social",
  booking: "Booking",
  none: "No website",
}
