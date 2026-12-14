"use client"

import { useId } from "react"

import { LeadWebsiteBadges } from "@/components/lead-website-badges"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { LeadDisplayContext } from "@/features/leads/components/lead-display-context"
import { GoogleLink } from "@/features/leads/components/lead-fields"
import { LeadReminder } from "@/features/leads/components/lead-reminder"
import { LeadSending } from "@/features/leads/components/lead-sending"
import { waitingSince, type QueueTab } from "@/lib/admin/queue"
import { formatDateTime } from "@/lib/format-date"
import { relativeTime } from "@/lib/relative-time"

import type { TeamLead } from "../queries"
import { LeadInfo } from "./lead-info"

/** What the admin can do with a lead in the queue. */
export type QueueAction = "demo_sent" | "sold" | "lost"

/** One lead that waits for the admin, with everything needed to finish it (PRD §9.4). */
export function QueueCard({
  lead,
  tab,
  isOwn,
  now,
  timezone,
  saving,
  onAction,
}: {
  lead: TeamLead
  tab: QueueTab
  /** The admin's own lead. */
  isOwn: boolean
  now: Date
  /** The admin's. */
  timezone: string
  saving: boolean
  onAction: (action: QueueAction) => void
}) {
  const nameId = useId()
  const locked = lead.pending_transfer_id !== null
  const place = [lead.type, lead.city].filter(Boolean).join(" · ")

  const action = (value: QueueAction, label: string) => (
    <Button
      className="flex-1 sm:flex-none"
      // The step that the tab is about stands out.
      variant={value === (tab === "demo_awaiting" ? "demo_sent" : "sold") ? "default" : "outline"}
      disabled={saving || locked}
      aria-describedby={nameId}
      onClick={() => onAction(value)}
    >
      {label}
    </Button>
  )

  return (
    <Card>
      <CardHeader className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id={nameId} className="font-heading text-base font-medium break-words">
            {lead.company}
          </h2>
          {place && <p className="text-muted-foreground">{place}</p>}
          <p>
            <span className="text-muted-foreground">Caller: </span>
            {isOwn ? "You" : lead.owner.username}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1 text-right">
          <StatusBadge status={lead.status} />
          {/* The follow-up is due by the caller's calendar. */}
          <LeadDisplayContext value={{ now, timezone: lead.owner.timezone, showList: false }}>
            <LeadReminder lead={lead} />
          </LeadDisplayContext>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Waiting lead={lead} tab={tab} now={now} timezone={timezone} />
          <div className="flex items-center gap-1">
            <LeadWebsiteBadges
              websiteKind={lead.website_kind}
              websiteUrl={lead.website_url}
              bookingUrl={lead.booking_url}
            />
            <GoogleLink lead={lead} />
          </div>
        </div>
        <div className="border-t pt-4">
          <LeadInfo lead={lead} />
        </div>
      </CardContent>
      <CardFooter className="flex-wrap gap-2">
        {action("demo_sent", tab === "demo_sent" ? "Send again" : "Mark Demo sent")}
        {action("sold", "Mark Sold")}
        {action("lost", "Mark Lost")}
        {saving && <Spinner aria-label="Saving" />}
        <LeadSending lead={lead} />
      </CardFooter>
    </Card>
  )
}

/** "Waiting since Tue 8 Dec, 14:30 · 5 days ago", or when the demo was sent. */
function Waiting({
  lead,
  tab,
  now,
  timezone,
}: {
  lead: TeamLead
  tab: QueueTab
  now: Date
  timezone: string
}) {
  const since = waitingSince(lead, tab)
  if (!since) return <span />
  // `now` is rounded down to the minute, so a change made just now can look later.
  const date = new Date(since)
  return (
    <p>
      <span className="text-muted-foreground">
        {tab === "demo_sent" ? "Demo sent" : "Waiting since"}{" "}
      </span>
      {formatDateTime(since, timezone)}
      <span className="text-muted-foreground"> · {relativeTime(date, date > now ? date : now)}</span>
    </p>
  )
}
