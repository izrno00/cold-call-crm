import { openDealsText } from "../admin/users"
import { LEAD_STATUSES, LEAD_STATUS_LABEL, type LeadStatus } from "../status"

const number = new Intl.NumberFormat("en-GB")

/** What sending some leads would send and leave out (`send_preview`). */
export type SendPreview = {
  sendable: number
  /** Left out: sold leads can't be sent. */
  sold: number
  /** Left out: already in a pending transfer. */
  sending: number
  // The rest count among the sendable ones.
  demo_awaiting: number
  /** Every open follow-up, also after a No answer, as in the queue. */
  demo_sent: number
  pending_payment: number
  /** A callback or follow-up due today or overdue. */
  due: number
}

/** A user leads can be sent to. */
export type Receiver = { id: string; username: string; isAdmin: boolean }

/** "1 lead", "1,200 leads". */
export function leadsText(count: number): string {
  return `${number.format(count)} ${count === 1 ? "lead" : "leads"}`
}

/** "Send Frizeri Osijek" for a list or one lead, "Send 12 leads" for a selection. */
export function sendTitle(target: { name: string } | { count: number }): string {
  return `Send ${"name" in target ? target.name : leadsText(target.count)}`
}

/** What the sending leaves out, one sentence each. */
export function leftOutTexts({
  sendable,
  sold,
  sending,
}: Pick<SendPreview, "sendable" | "sold" | "sending">): string[] {
  if (sendable + sold + sending === 0) return ["These leads are gone already."]
  const texts: string[] = []
  if (sold > 0) {
    texts.push(
      `${number.format(sold)} sold ${sold === 1 ? "lead stays" : "leads stay"} with you.`,
    )
  }
  if (sending > 0) {
    texts.push(`${leadsText(sending)} ${sending === 1 ? "is" : "are"} already being sent.`)
  }
  return texts
}

export type SendWarning = { title: string; text: string }

/**
 * Who gets the commission on the open deals that are being sent, or null when
 * there are none. The admin earns no commission, as the sender or the receiver.
 */
export function openDealsWarning(
  preview: Pick<SendPreview, "demo_awaiting" | "demo_sent" | "pending_payment">,
  { senderIsAdmin, receiver }: { senderIsAdmin: boolean; receiver: Receiver | null },
): SendWarning | null {
  const title = openDealsText(preview)
  if (!title) return null
  const who = receiver?.username ?? "the receiver"
  const text = senderIsAdmin
    ? `If they sell, ${who} earns the commission.`
    : receiver === null || receiver.isAdmin
      ? "If they sell, you earn no commission."
      : `If they sell, the commission goes to ${who}, not you.`
  return { title, text }
}

/** Callbacks and follow-ups that nobody can call while the transfer waits, or null. */
export function dueWarning(due: number, receiver: Receiver | null): SendWarning | null {
  if (due === 0) return null
  const one = due === 1
  return {
    title: `${number.format(due)} ${one ? "has" : "have"} a callback or follow-up due`,
    text: `Nobody can call ${one ? "it" : "them"} until ${receiver?.username ?? "the receiver"} accepts.`,
  }
}

/** The toast after sending, with the number the server really sent. */
export function sentText(count: number, username: string): string {
  return `${leadsText(count)} sent to ${username}. Waiting for an answer.`
}

/**
 * "Sending to ana", for a lead or list in a pending transfer. The name is
 * missing only if the transfer ended while the page was loading.
 */
export function sendingText(username: string | null): string {
  return username ? `Sending to ${username}` : "Being sent"
}

/** How many leads of a transfer had each status when it was sent. */
export type StatusCounts = Partial<Record<LeadStatus, number>>

/**
 * "80 New · 12 No answer · 3 Call later", in the order of the status list. The
 * spaces inside a part don't break, so a number stays with its label on a phone.
 */
export function statusCountsText(counts: StatusCounts): string {
  return LEAD_STATUSES.flatMap((status) => {
    const count = counts[status] ?? 0
    if (count === 0) return []
    return [`${number.format(count)} ${LEAD_STATUS_LABEL[status]}`.replaceAll(" ", "\u00a0")]
  }).join(" · ")
}

/** The toast after accepting, with the number that really moved. */
export function acceptedText(count: number): string {
  return `${leadsText(count)} added`
}

/** The toast after the sender took a transfer back. */
export function cancelledText(count: number): string {
  return `Transfer cancelled. The ${count === 1 ? "lead is" : "leads are"} yours again.`
}

/**
 * Why a transfer can't be answered or cancelled any more: it ended while the
 * page was open. `username` is the other person.
 */
export function endedText(
  viewer: "sender" | "receiver",
  status: "accepted" | "declined" | "cancelled",
  username: string,
): string {
  if (viewer === "sender") {
    return status === "cancelled"
      ? "This transfer was already cancelled."
      : `${username} already ${status} this transfer.`
  }
  return status === "cancelled"
    ? `${username} cancelled this transfer.`
    : `You already ${status} this transfer.`
}
