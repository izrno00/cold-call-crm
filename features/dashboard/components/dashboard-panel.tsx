"use client"

import { RiArrowLeftLine } from "@remixicon/react"
import { useEffect, useRef } from "react"

import { LeadWebsiteBadges } from "@/components/lead-website-badges"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { LeadCalls } from "@/features/leads/components/lead-calls"
import { GoogleLink, ResponsivePhone } from "@/features/leads/components/lead-fields"
import { LeadListLink } from "@/features/leads/components/lead-list-link"
import { LeadOpenState } from "@/features/leads/components/lead-open-state"
import { LeadReminder } from "@/features/leads/components/lead-reminder"
import { LeadSending } from "@/features/leads/components/lead-sending"
import { StatusMenu } from "@/features/leads/components/status-menu"
import type { LeadRow } from "@/features/leads/queries"
import { useIsMobile } from "@/hooks/use-mobile"
import type { SectionId } from "@/lib/dashboard/sections"
import { cn } from "@/lib/utils"

import { ReminderList, SECTION_EMPTY, SECTION_TITLE, YoursLabel } from "./reminder-section"

/** The panel's section list, with a lead opened from it on top. */
type PanelSection = { id: SectionId; leads: readonly LeadRow[]; total: number }

/**
 * The one panel of the dashboard: from the right on desktop, from the bottom
 * on phones. It shows a section's whole list or one lead. A lead opened from
 * the list takes its place and has a Back button, so panels never stack; the
 * list stays mounted behind it and keeps its scroll position.
 */
export function DashboardPanel({
  open,
  section,
  yours,
  lead,
  onClose,
  onOpenLead,
  onBack,
  renderDetails,
  children,
}: {
  open: boolean
  section: PanelSection | null
  /** Labels the list "Yours", in Team mode. */
  yours: boolean
  lead: LeadRow | null
  onClose: () => void
  onOpenLead: (id: string) => void
  /** Back from a lead to the section's list. */
  onBack: () => void
  renderDetails: (lead: LeadRow) => React.ReactNode
  /** Dialogs opened from the panel: inside it they are nested, so Escape closes only them. */
  children?: React.ReactNode
}) {
  const isMobile = useIsMobile()
  const listRef = useRef<HTMLDivElement>(null)
  const openedRef = useRef<string | null>(null)
  const leadId = lead?.id ?? null

  // Back puts the focus on the lead it came from.
  useEffect(() => {
    const from = openedRef.current
    openedRef.current = leadId
    if (leadId !== null || from === null) return
    listRef.current?.querySelector<HTMLElement>(`[data-open-lead="${from}"]`)?.focus()
  }, [leadId])

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        className={cn(
          "gap-0",
          isMobile
            ? "max-h-[92dvh] rounded-t-4xl"
            : "data-[side=right]:w-full data-[side=right]:sm:max-w-lg",
        )}
      >
        {lead ? (
          <SheetHeader className="pr-14">
            {section && (
              <Button
                variant="ghost"
                size="sm"
                // The focused item is hidden now, so the focus moves here.
                autoFocus
                className="-ml-3 w-fit text-muted-foreground"
                onClick={onBack}
              >
                <RiArrowLeftLine aria-hidden data-icon="inline-start" />
                {SECTION_TITLE[section.id]}
              </Button>
            )}
            <SheetTitle className="break-words">{lead.company}</SheetTitle>
            {lead.type && <SheetDescription>{lead.type}</SheetDescription>}
            <LeadListLink lead={lead} />
          </SheetHeader>
        ) : (
          section && (
            <SheetHeader className="pr-14">
              <SheetTitle className="flex items-baseline gap-2">
                {SECTION_TITLE[section.id]}
                {yours && <YoursLabel />}
              </SheetTitle>
              <SheetDescription>
                {section.total > section.leads.length
                  ? `Showing the first ${section.leads.length} of ${section.total}`
                  : `${section.total} ${section.total === 1 ? "lead" : "leads"}`}
              </SheetDescription>
            </SheetHeader>
          )
        )}
        {section && (
          <div
            ref={listRef}
            hidden={lead !== null}
            className="min-h-0 flex-1 overflow-y-auto px-6 pt-3 pb-6"
          >
            {section.leads.length === 0 ? (
              <p className="text-muted-foreground">{SECTION_EMPTY[section.id]}</p>
            ) : (
              <ReminderList leads={section.leads} onOpenLead={onOpenLead} />
            )}
          </div>
        )}
        {lead && (
          <div
            key={lead.id}
            className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pt-1 pb-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <ResponsivePhone phone={lead.phone} />
                <LeadOpenState lead={lead} />
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <StatusMenu lead={lead} />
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
            <LeadCalls lead={lead} />
            <div className="border-t pt-4">{renderDetails(lead)}</div>
          </div>
        )}
        {children}
      </SheetContent>
    </Sheet>
  )
}
