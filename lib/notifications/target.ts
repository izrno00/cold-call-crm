import { parseQueueTab, queueSearch } from "../admin/queue"
import { leadHref } from "../leads/view"
import { textField, type NotificationEvent } from "./describe"

/** A notification with what it points to now, not when it was written. */
export type LinkedNotification = NotificationEvent & {
  /** The lead, only while it exists and is the user's own. */
  lead: { id: string; list_id: string } | null
  /** The transfer, with the list that was sent: null once the list is gone. */
  transfer: { source_list_id: string | null } | null
}

/** The page a notification opens, or null when there is nothing to open (PRD §11.1). */
export function notificationTarget({
  type,
  data,
  lead,
  transfer,
}: LinkedNotification): string | null {
  switch (type) {
    case "demo_sent":
    case "sold":
    case "lead_lost":
    case "sale_cancelled":
      return lead && leadHref(lead.list_id, lead.id)
    case "payment_recorded":
      return "/payments"
    case "transfer_received":
      return "/lists"
    case "transfer_accepted":
    case "transfer_declined":
      return transfer?.source_list_id ? `/lists/${transfer.source_list_id}` : "/lists"
    case "queue_new":
      return `/admin/queue${queueSearch(parseQueueTab(textField(data, "status") ?? undefined))}`
    default:
      return null
  }
}

/** The demo of a "Demo sent", if its link is a web address. */
export function demoLink({ type, data }: NotificationEvent): string | null {
  const link = type === "demo_sent" ? textField(data, "demo_link") : null
  return link && /^https?:\/\//i.test(link) ? link : null
}
