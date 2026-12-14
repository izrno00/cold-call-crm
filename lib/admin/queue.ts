import type { LeadStatus } from "../status"

/** The tabs of the admin queue, in order (PRD §9.4). Also the values of `?tab=`. */
export const QUEUE_TABS = ["demo_awaiting", "pending_payment", "demo_sent"] as const
export type QueueTab = (typeof QUEUE_TABS)[number]

/** The statuses that wait for the admin: the count next to Queue in the sidebar. */
export const WAITING_STATUSES = ["demo_awaiting", "pending_payment"] as const

/** The longest list the page shows. The oldest come first, so nothing is forgotten. */
export const QUEUE_LIMIT = 200

/** `?tab=`; an unknown or missing value is Demo awaiting. */
export function parseQueueTab(value: string | string[] | undefined): QueueTab {
  const tab = Array.isArray(value) ? value[0] : value
  return QUEUE_TABS.find((known) => known === tab) ?? QUEUE_TABS[0]
}

/** The tab as a query string, or "" for the first one. */
export function queueSearch(tab: QueueTab): string {
  return tab === QUEUE_TABS[0] ? "" : `?tab=${tab}`
}

type Lead = {
  id: string
  status: LeadStatus
  status_changed_at: string | null
  demo_sent_at: string | null
  follow_up_at: string | null
}

/**
 * Whether a lead belongs in a tab. Demo sent is every open follow-up, so a lead
 * that didn't answer after its demo stays there.
 */
function isInTab(lead: Lead, tab: QueueTab): boolean {
  return tab === "demo_sent" ? lead.follow_up_at !== null : lead.status === tab
}

/** Since when a lead waits in its tab: the status, or the last time the demo was sent. */
export function waitingSince(lead: Lead, tab: QueueTab): string | null {
  return tab === "demo_sent" ? lead.demo_sent_at : lead.status_changed_at
}

/**
 * What the admin saved on a lead, for as long as the server's copy is the one
 * from before: `replaces` is that copy's `status_changed_at`, which every status
 * change renews.
 */
export type SavedChange<T> = { replaces: string | null; patch: Partial<T> }

/**
 * The leads of a tab, oldest first, with the admin's own changes on top. A lead
 * that was just handled leaves at once, and one whose demo was sent again moves
 * to the end. Once the server returns a newer copy of a lead, that one counts.
 */
export function queueRows<T extends Lead>(
  leads: readonly T[],
  saved: ReadonlyMap<string, SavedChange<T>>,
  tab: QueueTab,
): T[] {
  const time = (lead: T) => Date.parse(waitingSince(lead, tab) ?? "") || 0
  return (
    leads
      .map((lead) => {
        const change = saved.get(lead.id)
        return change?.replaces === lead.status_changed_at ? { ...lead, ...change.patch } : lead
      })
      .filter((lead) => isInTab(lead, tab))
      // Stable: leads of the same millisecond keep the server's order.
      .sort((a, b) => time(a) - time(b))
  )
}
