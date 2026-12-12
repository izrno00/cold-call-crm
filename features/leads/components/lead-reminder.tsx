"use client"

import { RiSendPlaneLine } from "@remixicon/react"

import { isDemoStillOpen, leadReminder } from "@/lib/leads/reminder"
import { LEAD_STATUS_LABEL } from "@/lib/status"
import { cn } from "@/lib/utils"

import type { LeadRow } from "../queries"
import { useLeadDisplay } from "./lead-display-context"

/**
 * The callback or follow-up line under the status badge, red once it is
 * overdue (PRD §4.4). A lead called without an answer after its demo also
 * keeps a small "Demo sent" marker, since its badge now says No answer.
 */
export function LeadReminder({
  lead,
}: {
  lead: Pick<LeadRow, "status" | "callback_at" | "follow_up_at">
}) {
  const { now, timezone } = useLeadDisplay()
  const reminder = leadReminder(lead, now, timezone)
  if (!reminder) return null
  return (
    <>
      {isDemoStillOpen(lead) && (
        <div className="flex items-center gap-1 text-xs text-status-demo-sent">
          <RiSendPlaneLine aria-hidden className="size-3" />
          {LEAD_STATUS_LABEL.demo_sent}
        </div>
      )}
      <div
        className={cn(
          "text-xs",
          reminder.state === "upcoming" && "text-muted-foreground",
          reminder.state === "overdue" && "font-medium text-destructive"
        )}
      >
        {reminder.text}
      </div>
    </>
  )
}
