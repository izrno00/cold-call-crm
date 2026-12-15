import { shortDayIn } from "../leads/reminder"
import { formatMoney } from "../money"
import { LOST_REASON_LABEL, type LostReason } from "../status"
import type { Enums, Json } from "../supabase/database.types"
import { leadsText } from "../transfers/summary"

export type NotificationType = Enums<"notification_type">

/** What happened, as stored: the type and its facts (DB.md §2.11). */
export type NotificationEvent = { type: NotificationType; data: Json }

export type NotificationText = {
  title: string
  /** The second line, if there is more to say. */
  detail: string | null
}

/** For a type or data this version of the app doesn't know. */
const FALLBACK: NotificationText = { title: "You have a new notification", detail: null }

// `data` is written by the database, but a row can be older or newer than the
// app, so nothing about it is taken for granted.

export function textField(data: Json, key: string): string | null {
  const value = fieldOf(data, key)
  return typeof value === "string" && value.trim() !== "" ? value : null
}

function numberField(data: Json, key: string): number | null {
  const value = fieldOf(data, key)
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

function fieldOf(data: Json, key: string): Json | undefined {
  return data !== null && typeof data === "object" && !Array.isArray(data) ? data[key] : undefined
}

/** The lines of a notification in the bell and in its toast (PRD §11.1). */
export function describeNotification(
  { type, data }: NotificationEvent,
  timeZone: string,
): NotificationText {
  const company = textField(data, "company")
  const username = textField(data, "username")

  switch (type) {
    case "demo_sent": {
      if (!company) return FALLBACK
      const followUp = new Date(textField(data, "follow_up_at") ?? "")
      return {
        title: `Demo sent to ${company}`,
        detail: Number.isNaN(followUp.getTime())
          ? null
          : `Follow up on ${shortDayIn(followUp, timeZone)}`,
      }
    }
    case "sold": {
      if (!company) return FALLBACK
      const commission = numberField(data, "commission") ?? 0
      const paid = fieldOf(data, "paid") === true
      return {
        title: `${company} was marked Sold`,
        detail:
          commission > 0
            ? `Your commission: ${formatMoney(commission)}${paid ? ", paid" : ""}`
            : null,
      }
    }
    case "lead_lost": {
      if (!company) return FALLBACK
      const reason = textField(data, "lost_reason")
      return {
        title: `${company} was marked Lost`,
        detail: reason ? (LOST_REASON_LABEL[reason as LostReason] ?? null) : null,
      }
    }
    case "sale_cancelled":
      if (!company) return FALLBACK
      return {
        title: `The sale to ${company} was cancelled`,
        detail: "Its commission was removed",
      }
    case "payment_recorded": {
      const amount = numberField(data, "amount")
      if (amount === null) return FALLBACK
      const sales = numberField(data, "sales") ?? 0
      return {
        title: `You were paid ${formatMoney(amount)}`,
        detail: company ? `For ${company}` : sales > 1 ? `For ${sales} sales` : null,
      }
    }
    case "transfer_received":
    case "transfer_accepted":
    case "transfer_declined": {
      const listName = textField(data, "list_name")
      const count = numberField(data, "lead_count")
      if (!username || !listName || count === null) return FALLBACK
      // Selected leads have a made-up list name, so their number says more.
      const wholeList = fieldOf(data, "whole_list") === true
      const what = wholeList ? listName : leadsText(count)
      if (type === "transfer_received") {
        return { title: `${username} sent you ${what}`, detail: wholeList ? leadsText(count) : null }
      }
      const answer = type === "transfer_accepted" ? "accepted" : "declined"
      return { title: `${username} ${answer} ${what}`, detail: null }
    }
    case "queue_new": {
      if (!company) return FALLBACK
      const price = numberField(data, "agreed_price")
      const buys = textField(data, "status") === "pending_payment"
      const parts = [username && `From ${username}`, buys && price !== null && formatMoney(price)]
      return {
        title: `${company} ${buys ? "agreed to buy" : "wants a demo"}`,
        detail: parts.filter(Boolean).join(" · ") || null,
      }
    }
    default:
      return FALLBACK
  }
}
