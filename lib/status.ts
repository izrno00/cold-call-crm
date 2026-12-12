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

export type DemoChannel = Enums<"demo_channel">
export type LostReason = Enums<"lost_reason">

export const DEMO_CHANNEL_LABEL: Record<DemoChannel, string> = {
  email: "Email",
  whatsapp: "WhatsApp",
  facebook: "Facebook",
  instagram: "Instagram",
}

export const LOST_REASON_LABEL: Record<LostReason, string> = {
  not_interested: "Not interested",
  has_someone: "Already has someone",
  too_expensive: "Too expensive",
  business_closed: "Business closed",
  wrong_number: "Wrong number",
  demo_not_bought: "Demo not bought",
}

export const DEMO_CHANNELS: readonly DemoChannel[] = Constants.public.Enums.demo_channel

/** The six reasons of the Lost pop-up, in the order shown (PRD §4.1). */
export const LOST_REASONS: readonly LostReason[] = Constants.public.Enums.lost_reason

/**
 * What a caller can pick in the status dropdown, in order (PRD §4.1). The
 * admin also gets Demo sent there; Sold has its own flow (M5).
 */
export const CALLER_STATUSES: readonly LeadStatus[] = [
  "new",
  "no_answer",
  "call_later",
  "demo_awaiting",
  "pending_payment",
  "lost",
]

/** These open a pop-up for their details; New and No answer save at once. */
export const POPUP_STATUSES = [
  "call_later",
  "demo_awaiting",
  "demo_sent",
  "pending_payment",
  "lost",
] as const
export type PopupStatus = (typeof POPUP_STATUSES)[number]

export function isPopupStatus(status: LeadStatus): status is PopupStatus {
  return (POPUP_STATUSES as readonly LeadStatus[]).includes(status)
}
