import type { LeadStatus } from "../status"

type Lead = {
  status: LeadStatus
  callback_at: string | null
  demo_contact: string | null
  demo_link: string | null
  demo_sent_at: string | null
  demo_note: string | null
  follow_up_at: string | null
  agreed_price: number | null
  lost_reason: string | null
}

export type StatusDetailKey =
  | "callback_at"
  | "demo_contact"
  | "demo_link"
  | "demo_sent_at"
  | "demo_note"
  | "follow_up_at"
  | "agreed_price"
  | "lost_reason"

const DEMO_STATUSES: ReadonlySet<LeadStatus> = new Set([
  "demo_awaiting",
  "demo_sent",
  "pending_payment",
  "sold",
])
const SENT_STATUSES: ReadonlySet<LeadStatus> = new Set([
  "demo_sent",
  "pending_payment",
  "sold",
])
const PRICE_STATUSES: ReadonlySet<LeadStatus> = new Set(["pending_payment", "sold"])

/**
 * Which status fields the expanded view shows (PRD §7.3): only those that
 * apply to the lead's status and have a value. After a No answer the follow-up
 * is still open, so the demo stays in view for the next call (PRD §4.4).
 * `earlierDemo` also shows a demo that was sent before the lead went back to
 * Demo awaiting: the admin makes the next one (PRD §9.4).
 */
export function statusDetailKeys(lead: Lead, { earlierDemo = false } = {}): StatusDetailKey[] {
  const keys: StatusDetailKey[] = []
  const { status } = lead
  const followUp = lead.follow_up_at !== null
  if (status === "call_later" && lead.callback_at) keys.push("callback_at")
  if ((DEMO_STATUSES.has(status) || followUp) && lead.demo_contact) keys.push("demo_contact")
  if (SENT_STATUSES.has(status) || followUp || (earlierDemo && status === "demo_awaiting")) {
    if (lead.demo_link) keys.push("demo_link")
    if (lead.demo_sent_at) keys.push("demo_sent_at")
    if (lead.demo_note) keys.push("demo_note")
    if (followUp) keys.push("follow_up_at")
  }
  if (PRICE_STATUSES.has(status) && lead.agreed_price !== null) keys.push("agreed_price")
  if (status === "lost" && lead.lost_reason) keys.push("lost_reason")
  return keys
}
