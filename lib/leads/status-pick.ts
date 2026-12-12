import { parseDecimal } from "../csv/numbers"
import {
  DEMO_CHANNELS,
  type DemoChannel,
  type LeadStatus,
  type LostReason,
} from "../status"
import { socialNetworkOf } from "../website/classify"
import { cleanUrl, isPlausibleHost } from "../website/normalize"
import { cleanContactField } from "./form"

/**
 * A status pick (PRD §4.1, §4.2): the status and what its pop-up collected.
 * `notes` is set only when the user changed the lead's note there; `demoNote`
 * is the admin's separate note for the caller.
 */
export type StatusPick =
  | { status: "new" | "no_answer" }
  | { status: "call_later"; callbackAt: string; notes?: string }
  | { status: "demo_awaiting"; channel: DemoChannel; contact: string; notes?: string }
  | { status: "demo_sent"; link: string; demoNote: string; notes?: string }
  | {
      status: "pending_payment"
      channel: DemoChannel
      contact: string
      price: number
      notes?: string
    }
  | { status: "lost"; reason: LostReason | null; notes?: string }

/** What the pop-up looks at when it pre-fills the demo contact. */
type ContactSource = {
  phone: string | null
  email: string | null
  facebook_url: string | null
  instagram_url: string | null
  demo_channel: DemoChannel | null
  demo_contact: string | null
}

/**
 * The contact to offer for a channel: the last demo contact if it was for
 * this channel, otherwise the lead's own detail (email, phone for WhatsApp,
 * Facebook, Instagram). Empty when there is none.
 */
export function demoContactDefault(channel: DemoChannel, lead: ContactSource): string {
  if (lead.demo_channel === channel && lead.demo_contact) return lead.demo_contact
  switch (channel) {
    case "email":
      return lead.email ?? ""
    case "whatsapp":
      return lead.phone ?? ""
    case "facebook":
      return lead.facebook_url ?? ""
    case "instagram":
      return lead.instagram_url ?? ""
  }
}

/** The channel the pop-up starts on: the last one used, else one that has a detail. */
export function defaultDemoChannel(lead: ContactSource): DemoChannel {
  if (lead.demo_channel) return lead.demo_channel
  return DEMO_CHANNELS.find((channel) => demoContactDefault(channel, lead)) ?? "email"
}

export const PRICE_MAX = 9_999_999_999.99

export type PriceResult = { ok: true; value: number } | { ok: false; error: string }

/**
 * An agreed price as typed: `1200`, `1200.50`, `1.200,50`, `1 200,5`, `1.200`
 * (a lone point followed by three digits is a thousands separator, as in
 * Croatian), with an optional € sign. Must be above 0, with at most 2 decimals.
 */
export function parsePrice(text: string): PriceResult {
  const cleaned = text.replace(/€|eur\b/gi, "").trim()
  if (!cleaned) return { ok: false, error: "Enter the agreed price." }

  const grouped = /^\d{1,3}(\.\d{3})+$/.test(cleaned) ? cleaned.replace(/\./g, "") : cleaned
  const value = parseDecimal(grouped)
  if (value === null || value < 0) return { ok: false, error: "Enter a price like 1200 or 1.200,50." }
  if (value === 0) return { ok: false, error: "The price must be more than 0." }
  if (Math.abs(value * 100 - Math.round(value * 100)) > 1e-6) {
    return { ok: false, error: "Use at most 2 decimals." }
  }
  if (value > PRICE_MAX) return { ok: false, error: "That price is too high." }
  return { ok: true, value: Math.round(value * 100) / 100 }
}

/** Limits of `set_lead_status` for Demo sent. */
export const DEMO_LINK_MAX = 2000
export const DEMO_NOTE_MAX = 2000

export type DemoLinkResult = { ok: true; value: string } | { ok: false; error: string }

/**
 * The demo link as typed: an http(s) address, with `https://` added when it is
 * missing. Unlike `cleanUrl` it keeps the path and query as they are, because
 * a preview link can carry a token that must not be decoded or dropped.
 */
export function parseDemoLink(text: string): DemoLinkResult {
  const typed = text.trim()
  if (!typed) return { ok: false, error: "Enter the demo link." }

  const invalid = { ok: false, error: "Enter a full link, like https://demo.example.com." } as const
  if (/\s/.test(typed)) return invalid
  let url: URL
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`)
  } catch {
    return invalid
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return invalid
  // `mailto:a@b.hr` with https:// added parses as credentials + host `b.hr`.
  if (url.username || url.password || !isPlausibleHost(url.hostname)) return invalid
  if (url.href.length > DEMO_LINK_MAX) return { ok: false, error: "That link is too long." }
  return { ok: true, value: url.href }
}

export type ContactToSave = {
  email?: string
  facebook_url?: string
  instagram_url?: string
}

/**
 * The lead field a demo contact belongs to, if it fits one: an email address
 * for Email, a link to that site for Facebook or Instagram. A phone number
 * (WhatsApp) is the lead's phone already. The database writes it only when the
 * lead's field is empty.
 */
export function contactToSave(channel: DemoChannel, contact: string): ContactToSave {
  if (channel === "email") {
    const email = cleanContactField("email", contact)
    return email.ok && email.value ? { email: email.value } : {}
  }
  if (channel === "facebook" || channel === "instagram") {
    const url = cleanUrl(contact)
    if (url && socialNetworkOf(url) === channel) {
      return channel === "facebook" ? { facebook_url: url } : { instagram_url: url }
    }
  }
  return {}
}

/** `p_details` of `set_lead_status` for a pick. */
export function pickDetails(pick: StatusPick): Record<string, string | number> {
  const details: Record<string, string | number> = {}
  switch (pick.status) {
    case "call_later":
      details.callback_at = pick.callbackAt
      break
    case "demo_awaiting":
    case "pending_payment":
      details.demo_channel = pick.channel
      details.demo_contact = pick.contact.trim()
      Object.assign(details, contactToSave(pick.channel, pick.contact))
      if (pick.status === "pending_payment") details.agreed_price = pick.price
      break
    case "demo_sent":
      details.demo_link = pick.link
      details.demo_note = pick.demoNote.trim()
      break
    case "lost":
      if (pick.reason) details.lost_reason = pick.reason
      break
  }
  if ("notes" in pick && pick.notes !== undefined) details.notes = pick.notes
  return details
}

type CallState = { call_count: number; follow_up_at: string | null }

/**
 * What a row shows until the server answers, for a pick that saves at once.
 * The server's values replace it. A No answer keeps an open follow-up.
 */
export function quickPickPatch(
  lead: CallState,
  status: "new" | "no_answer",
  now: Date,
): {
  status: LeadStatus
  callback_at: null
  follow_up_at: string | null
  call_count: number
  last_call_at: string
  last_call_status: LeadStatus
} {
  return {
    status,
    callback_at: null,
    follow_up_at: status === "no_answer" ? lead.follow_up_at : null,
    call_count: lead.call_count + 1,
    last_call_at: now.toISOString(),
    last_call_status: status,
  }
}
