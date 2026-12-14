import { ALL_TIME, monthOf } from "../months"
import { parseSalesView, salesSearch } from "../sales/view"
import { LEAD_STATUS_LABEL, LOST_REASON_LABEL, LOST_REASONS, type LostReason } from "../status"

/**
 * What the Users pages show: a month, and on a user's page also a page of their
 * sales. It lives in the URL, so a row keeps the month when it opens the user.
 */
export type UserView = {
  /** `2026-12`. Never "All time", unlike on the Sales page. */
  month: string
  /** Of all the user's sales, whatever the month. */
  page: number
}

/** Reads a view from the URL. Unknown or broken values are the defaults. */
export function parseUserView(
  params: Record<string, string | string[] | undefined>,
  today: string,
): UserView {
  const { month, page } = parseSalesView(params, today)
  return { month: month === ALL_TIME ? monthOf(today) : month, page }
}

/** The view as a query string, or "" for the current month and the first page. */
export function userSearch(
  { month, page = 1 }: { month: string; page?: number },
  today: string,
): string {
  return salesSearch({ month, page }, today)
}

/** How many Lost calls had each reason. "none" is a call without a reason. */
export type LostReasonCounts = Partial<Record<LostReason | "none", number>>

/** The reasons that came up, the most common first, the rest in the order of the Lost pop-up. */
export function lostReasonRows(
  counts: LostReasonCounts,
): { reason: LostReason | "none"; label: string; count: number }[] {
  return [...LOST_REASONS, "none" as const]
    .map((reason) => ({
      reason,
      label: reason === "none" ? "No reason" : LOST_REASON_LABEL[reason],
      count: counts[reason] ?? 0,
    }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count)
}

/** What deactivating a user affects (`deactivation_preview`). */
export type DeactivationPreview = {
  lists: number
  leads: number
  demo_awaiting: number
  /** Every open follow-up, also after a No answer, as in the queue. */
  demo_sent: number
  pending_payment: number
  call_later: number
  /** Commission not paid yet. */
  owed: number
}

/** "3 open deals: 1 Demo awaiting, 2 Pending payment", or null when there are none. */
export function openDealsText(
  preview: Pick<DeactivationPreview, "demo_awaiting" | "demo_sent" | "pending_payment">,
): string | null {
  const open = (["demo_awaiting", "demo_sent", "pending_payment"] as const).filter(
    (status) => preview[status] > 0,
  )
  if (open.length === 0) return null
  const total = open.reduce((sum, status) => sum + preview[status], 0)
  const parts = open.map((status) => `${preview[status]} ${LEAD_STATUS_LABEL[status]}`)
  return `${total} open ${total === 1 ? "deal" : "deals"}: ${parts.join(", ")}`
}

/** The highest "Audits per day" the database accepts. 0 means no audits. */
export const AUDIT_LIMIT_MAX = 1000

/** "Audits per day" as typed, or null if it isn't a whole number from 0 to 1000. */
export function parseAuditLimit(text: string): number | null {
  const cleaned = text.trim()
  if (!/^\d+$/.test(cleaned)) return null
  const limit = Number(cleaned)
  return limit <= AUDIT_LIMIT_MAX ? limit : null
}
