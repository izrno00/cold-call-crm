"use client"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { useLeadDisplay } from "@/features/leads/components/lead-display-context"
import { isInteractiveTarget, ResponsivePhone } from "@/features/leads/components/lead-fields"
import { LeadReminder } from "@/features/leads/components/lead-reminder"
import { LeadSending } from "@/features/leads/components/lead-sending"
import { StatusMenu } from "@/features/leads/components/status-menu"
import type { LeadRow } from "@/features/leads/queries"
import type { SectionId } from "@/lib/dashboard/sections"
import { callbackTime, leadReminder } from "@/lib/leads/reminder"

/** Items a section shows before "Show all" (PRD §6.3). */
const SHOWN = 5

export const SECTION_TITLE: Record<SectionId, string> = {
  overdue: "Overdue callbacks",
  today: "Call later today",
  follow_up: "Follow-ups",
}

export const SECTION_EMPTY: Record<SectionId, string> = {
  overdue: "No overdue callbacks.",
  today: "No more callbacks today.",
  follow_up: "No follow-ups to call.",
}

/** "Yours", next to a list's title while the page shows the team's numbers. */
export function YoursLabel() {
  return <span className="text-sm font-normal text-muted-foreground">Yours</span>
}

/** One work list on the dashboard: its first items, and the way to the rest. */
export function ReminderSection({
  section,
  leads,
  total,
  yours,
  onOpenLead,
  onShowAll,
}: {
  section: SectionId
  leads: readonly LeadRow[]
  /** All leads in the list; more than `leads` when the list was capped. */
  total: number
  /** Labels the list "Yours", in Team mode. */
  yours: boolean
  onOpenLead: (id: string) => void
  onShowAll: () => void
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <h2>{SECTION_TITLE[section]}</h2>
          {total > 0 && (
            <Badge variant="secondary" className="tabular-nums">
              {total}
            </Badge>
          )}
          {yours && <YoursLabel />}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {leads.length === 0 ? (
          <p className="text-muted-foreground">{SECTION_EMPTY[section]}</p>
        ) : (
          <ReminderList leads={leads.slice(0, SHOWN)} onOpenLead={onOpenLead} />
        )}
      </CardContent>
      {total > SHOWN && (
        <CardFooter className="mt-auto">
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            aria-haspopup="dialog"
            aria-label={`Show all ${total}: ${SECTION_TITLE[section]}`}
            onClick={onShowAll}
          >
            Show all ({total})
          </Button>
        </CardFooter>
      )}
    </Card>
  )
}

/** The items of a list, in its section and in the panel. */
export function ReminderList({
  leads,
  onOpenLead,
}: {
  leads: readonly LeadRow[]
  onOpenLead: (id: string) => void
}) {
  return (
    <ul className="-my-3 divide-y">
      {leads.map((lead) => (
        <ReminderItem key={lead.id} lead={lead} onOpen={() => onOpenLead(lead.id)} />
      ))}
    </ul>
  )
}

function ReminderItem({ lead, onOpen }: { lead: LeadRow; onOpen: () => void }) {
  return (
    <li
      className="group/item flex cursor-pointer items-start justify-between gap-3 py-3"
      onClick={(event) => {
        // Clicks inside a menu bubble up through portals.
        if (!event.currentTarget.contains(event.target as Node)) return
        if (isInteractiveTarget(event.target)) return
        onOpen()
      }}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <button
          type="button"
          data-open-lead={lead.id}
          aria-haspopup="dialog"
          className="w-fit max-w-full cursor-pointer rounded-sm text-left font-medium break-words underline-offset-4 outline-none group-hover/item:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          onClick={onOpen}
        >
          {lead.company}
        </button>
        <ResponsivePhone phone={lead.phone} />
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <StatusMenu lead={lead} />
        <LeadSending lead={lead} />
        <ReminderTime lead={lead} />
      </div>
    </li>
  )
}

/**
 * When to call: the callback's time, or where the follow-up stands. An item
 * that was just called shows what its new status says, if anything.
 */
function ReminderTime({ lead }: { lead: LeadRow }) {
  const { now, timezone } = useLeadDisplay()
  if (lead.status !== "call_later" || !lead.callback_at) return <LeadReminder lead={lead} />
  const overdue = leadReminder(lead, now, timezone)?.state === "overdue"
  return (
    <div className="flex items-center gap-1.5 text-xs tabular-nums">
      {overdue && <Badge variant="destructive">Overdue</Badge>}
      {callbackTime(lead.callback_at, now, timezone)}
    </div>
  )
}
