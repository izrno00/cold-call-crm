"use client"

import { storedWorkingHours } from "@/lib/hours"
import { openLabel, openState } from "@/lib/open-now"
import { cn } from "@/lib/utils"

import type { LeadRow } from "../queries"
import { useLeadDisplay } from "./lead-display-context"

/** "Open", "Opens 9:00" or "Closed"; nothing if the hours are unknown (PRD §7.3). */
export function LeadOpenState({ lead }: { lead: Pick<LeadRow, "working_hours"> }) {
  const { now } = useLeadDisplay()
  const hours = storedWorkingHours(lead.working_hours)
  if (!hours) return null
  const open = openState(hours, now)
  return (
    <div
      className={cn("text-xs", open.state === "open" ? "font-medium" : "text-muted-foreground")}
    >
      {openLabel(open)}
    </div>
  )
}
