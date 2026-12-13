"use client"

import { StatusBadge } from "@/components/status-badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { useLeadDisplay } from "@/features/leads/components/lead-display-context"
import { isInteractiveTarget } from "@/features/leads/components/lead-fields"
import { relativeTime } from "@/lib/relative-time"
import { cn } from "@/lib/utils"

import type { ActivityCall } from "../queries"
import { useDashboardView } from "./dashboard-view"

/** The latest calls with their results (PRD §6.3). Calls only, so no Demo sent. */
export function RecentActivity({
  calls,
  onOpenLead,
}: {
  calls: readonly ActivityCall[]
  onOpenLead: (id: string) => void
}) {
  // The only list here that follows the Me / Team switch.
  const loading = useDashboardView().requested !== null
  return (
    <Card aria-busy={loading} className={cn("transition-opacity", loading && "opacity-50")}>
      <CardHeader>
        <CardTitle>
          <h2>Recent activity</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {calls.length === 0 ? (
          <p className="text-muted-foreground">No calls yet.</p>
        ) : (
          <ul className="-my-3 divide-y">
            {calls.map((call) => (
              <ActivityItem key={call.id} call={call} onOpenLead={onOpenLead} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function ActivityItem({
  call,
  onOpenLead,
}: {
  call: ActivityCall
  onOpenLead: (id: string) => void
}) {
  const { now } = useLeadDisplay()
  const { leadId } = call
  // `now` is rounded down to the minute, so a call made just now can be later.
  const at = new Date(call.at)
  const ago = relativeTime(at, at > now ? at : now)
  return (
    <li
      className={cn(
        "group/item flex items-start justify-between gap-3 py-3",
        leadId && "cursor-pointer",
      )}
      onClick={(event) => {
        if (leadId && !isInteractiveTarget(event.target)) onOpenLead(leadId)
      }}
    >
      <div className="flex min-w-0 flex-col gap-1">
        {leadId ? (
          <button
            type="button"
            aria-haspopup="dialog"
            className="w-fit max-w-full cursor-pointer rounded-sm text-left font-medium break-words underline-offset-4 outline-none group-hover/item:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            onClick={() => onOpenLead(leadId)}
          >
            {call.company}
          </button>
        ) : (
          <span className="break-words">{call.company}</span>
        )}
        <div className="text-xs text-muted-foreground">
          {call.username ? `${call.username} · ${ago}` : ago}
        </div>
      </div>
      <StatusBadge status={call.status} className="shrink-0" />
    </li>
  )
}
