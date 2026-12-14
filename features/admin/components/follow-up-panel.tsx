"use client"

import Link from "next/link"

import { LeadWebsiteBadges } from "@/components/lead-website-badges"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { LeadCalls } from "@/features/leads/components/lead-calls"
import { LeadDisplayContext } from "@/features/leads/components/lead-display-context"
import { GoogleLink } from "@/features/leads/components/lead-fields"
import { LeadReminder } from "@/features/leads/components/lead-reminder"
import { LeadSending } from "@/features/leads/components/lead-sending"
import { useIsMobile } from "@/hooks/use-mobile"
import { cn } from "@/lib/utils"

import type { TeamLead } from "../queries"
import { LeadInfo } from "./lead-info"

/**
 * A lead with an open follow-up, read-only: from the right on desktop, from the
 * bottom on phones. The admin's own lead also links to its list, where it can
 * be changed.
 */
export function FollowUpPanel({
  lead,
  open,
  isOwn,
  now,
  onClose,
}: {
  /** It stays while the panel closes. */
  lead: TeamLead | null
  open: boolean
  /** The admin's own lead. */
  isOwn: boolean
  now: Date
  onClose: () => void
}) {
  const isMobile = useIsMobile()
  const place = [lead?.type, lead?.city].filter(Boolean).join(" · ")

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        className={cn(
          "gap-0",
          isMobile
            ? "max-h-[92dvh] rounded-t-4xl"
            : "data-[side=right]:w-full data-[side=right]:sm:max-w-md",
        )}
      >
        {lead && (
          // The follow-up is due by the lead owner's calendar.
          <LeadDisplayContext value={{ now, timezone: lead.owner.timezone, showList: false }}>
            <SheetHeader className="pr-14">
              <SheetTitle className="break-words">{lead.company}</SheetTitle>
              {place && <SheetDescription>{place}</SheetDescription>}
            </SheetHeader>
            <div
              key={lead.id}
              className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pt-1 pb-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <p>
                    <span className="text-muted-foreground">Caller: </span>
                    {isOwn ? "You" : lead.owner.username}
                  </p>
                  <LeadCalls lead={lead} />
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                  <StatusBadge status={lead.status} />
                  <LeadSending lead={lead} />
                  <LeadReminder lead={lead} />
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <LeadWebsiteBadges
                  websiteKind={lead.website_kind}
                  websiteUrl={lead.website_url}
                  bookingUrl={lead.booking_url}
                />
                <GoogleLink lead={lead} />
              </div>
              <div className="border-t pt-4">
                <LeadInfo lead={lead} stacked />
              </div>
            </div>
            {isOwn && (
              <SheetFooter>
                <Button
                  variant="outline"
                  render={<Link href={`/lists/${lead.list_id}`} />}
                  nativeButton={false}
                >
                  Open its list
                </Button>
              </SheetFooter>
            )}
          </LeadDisplayContext>
        )}
      </SheetContent>
    </Sheet>
  )
}
