"use client"

import { relativeTime } from "@/lib/relative-time"
import { LEAD_STATUS_LABEL } from "@/lib/status"
import { cn } from "@/lib/utils"

import type { LeadRow } from "../queries"
import { useLeadDisplay } from "./lead-display-context"

/**
 * "3 calls · No answer, 2 days ago" (PRD §7.3). In the table (`stacked`) the
 * last outcome is a second line, like the other columns' details.
 */
export function LeadCalls({
  lead,
  stacked = false,
}: {
  lead: Pick<LeadRow, "call_count" | "last_call_at" | "last_call_status">
  stacked?: boolean
}) {
  const { now } = useLeadDisplay()
  const { call_count: count, last_call_at: at, last_call_status: status } = lead
  if (count === 0) return <span className="text-muted-foreground">No calls yet</span>

  // `now` is rounded down to the minute and the call was timed by the server,
  // so a call made just now can look like it is in the future.
  const calledAt = at ? new Date(at) : null
  const calls = `${count} ${count === 1 ? "call" : "calls"}`
  const last =
    status && calledAt
      ? `${LEAD_STATUS_LABEL[status]}, ${relativeTime(calledAt, calledAt > now ? calledAt : now)}`
      : null
  return (
    <div>
      <span className={cn(stacked && "block")}>{calls}</span>
      {last && (
        <span className={cn("text-muted-foreground", stacked && "block text-xs")}>
          {!stacked && " · "}
          {last}
        </span>
      )}
    </div>
  )
}
