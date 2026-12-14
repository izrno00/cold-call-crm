"use client"

import { useNow } from "@/hooks/use-now"
import { useRefreshOnReturn } from "@/hooks/use-refresh-on-return"

import type { PendingTransfers } from "../queries"
import { IncomingTransfer, type TargetList } from "./incoming-transfer"
import { OutgoingTransfer } from "./outgoing-transfer"

/**
 * The transfers that wait for an answer, at the top of the Leads page (PRD §8).
 *
 * Keep it mounted when there are none, because it also reloads the page when
 * the user comes back to it, so new transfers show up.
 */
export function TransfersSection({
  transfers: { incoming, outgoing },
  lists,
  serverNow,
}: {
  transfers: PendingTransfers
  /** The user's lists that selected leads can be accepted into. */
  lists: readonly TargetList[]
  /** The time of the request (`lib/server-now.ts`). */
  serverNow: number
}) {
  useRefreshOnReturn()
  const now = useNow(serverNow)

  if (incoming.length + outgoing.length === 0) return null

  return (
    <section aria-label="Transfers" className="flex flex-col gap-3">
      {incoming.length > 0 && (
        <ul aria-label="Sent to you" className="flex flex-col gap-3">
          {incoming.map((transfer) => (
            <li key={transfer.id}>
              <IncomingTransfer transfer={transfer} lists={lists} now={now} />
            </li>
          ))}
        </ul>
      )}
      {outgoing.length > 0 && (
        <ul aria-label="Sent by you" className="flex flex-col gap-2">
          {outgoing.map((transfer) => (
            <li key={transfer.id}>
              <OutgoingTransfer transfer={transfer} now={now} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
