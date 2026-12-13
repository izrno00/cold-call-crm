"use client"

import { useRouter } from "next/navigation"
import { useEffect, useEffectEvent, useRef, useState } from "react"

import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { LeadDetails } from "@/features/leads/components/lead-details"
import { LeadDisplayContext } from "@/features/leads/components/lead-display-context"
import { LeadStatusContext } from "@/features/leads/components/lead-status-context"
import { StatusDialog } from "@/features/leads/components/status-dialog"
import { useLeadEdits } from "@/features/leads/components/use-lead-edits"
import { UNDO_TOAST_MS, useStatusPicker } from "@/features/leads/components/use-status-picker"
import type { LeadRow } from "@/features/leads/queries"
import { useNow } from "@/hooks/use-now"
import { useTransientState } from "@/hooks/use-transient-open"
import {
  buildSections,
  clockMovedLeads,
  freshLeads,
  holdFor,
  mergeLeads,
  patchWorkLead,
  SECTION_LIMIT,
  unstale,
  type Holds,
  type SectionId,
} from "@/lib/dashboard/sections"
import type { DashboardScope } from "@/lib/dashboard/view"
import { cn } from "@/lib/utils"

import type { ActivityCall, WorkLists } from "../queries"
import { DashboardPanel } from "./dashboard-panel"
import { RecentActivity } from "./recent-activity"
import { ReminderSection } from "./reminder-section"

const NO_HOLDS: Holds = new Map()

/** What the panel shows. It keeps its content while it closes. */
type Panel = { open: boolean; section: SectionId | null; leadId: string | null }

const GRID = "grid gap-4 sm:gap-6 lg:grid-cols-2"

/**
 * Whom to call now, and the latest calls (PRD §6.3). It owns the leads on
 * screen: they come from the server and are patched by the user's own picks.
 * A lead that was just called stays in its place until the Undo time ends.
 * Every saved pick also reloads the page's data, for the cards and the graph.
 */
export function DashboardLists({
  leads: serverLeads,
  totals,
  calls,
  scope,
  timezone,
  serverNow,
  isAdmin,
}: {
  /** The leads of the three lists and of `calls`; a lead may be in both. */
  leads: readonly LeadRow[]
  totals: WorkLists["totals"]
  calls: readonly ActivityCall[]
  /** Whose calls `calls` are. The leads are the user's own in both scopes. */
  scope: DashboardScope
  timezone: string
  /** The time of the request (`lib/server-now.ts`). */
  serverNow: number
  /** The admin can also set Demo sent. Every lead here is their own. */
  isAdmin: boolean
}) {
  const router = useRouter()
  const now = useNow(serverNow)
  const [source, setSource] = useState(serverLeads)
  const [state, setState] = useState(() => freshLeads(serverLeads))
  // Both end when the page is hidden (guides/preserving-ui-state.md).
  const [holds, setHolds] = useTransientState<Holds>(NO_HOLDS)
  const [panel, setPanel] = useTransientState<Panel | null>(null)
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  // What the callbacks below read: they can run long after the render that made them.
  const latest = useRef({ state, now, saving: new Set() as ReadonlySet<string> })
  const getRow = (id: string) => latest.current.state.byId.get(id)

  function patchLead(id: string, patch: Partial<LeadRow>) {
    setState((s) => patchWorkLead<LeadRow>(s, id, patch))
  }

  function release(id: string) {
    clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setHolds((current) => {
      if (!current.has(id)) return current
      const next = new Map(current)
      next.delete(id)
      return next
    })
  }

  /** Keeps the lead where it is for as long as its Undo toast shows, counted from its last change. */
  function hold(id: string) {
    const lead = getRow(id)
    const place = lead && holdFor(lead, latest.current.now, timezone)
    // A lead that is called again while it is held keeps its first place.
    if (place) setHolds((current) => (current.has(id) ? current : new Map(current).set(id, place)))
    clearTimeout(timers.current.get(id))
    timers.current.set(
      id,
      setTimeout(() => {
        // A slow save: its Undo toast is still to come.
        if (latest.current.saving.has(id)) hold(id)
        else release(id)
      }, UNDO_TOAST_MS),
    )
  }

  const { saveNotes, saveContact } = useLeadEdits({ getRow, patchLead })
  const picker = useStatusPicker({
    getRow,
    patchLead: (id, patch) => {
      hold(id)
      patchLead(id, patch)
    },
    // `onSaved` always reloads the page on screen, this one or another.
    isHidden: () => false,
    refreshPage: () => {},
    onSaved: (id, change) => {
      if (change === "undo") {
        release(id)
        setState((s) => unstale(s, id))
      }
      router.refresh()
    },
  })
  const { saving } = picker

  if (source !== serverLeads) {
    setSource(serverLeads)
    const keep = new Set(holds.keys())
    if (panel?.leadId) keep.add(panel.leadId)
    setState(mergeLeads(state, serverLeads, { keep, saving }))
  }

  useEffect(() => {
    latest.current = { state, now, saving }
  })

  // The cards are counted by the server, so reload when the clock moves a lead.
  const shownNow = useRef(now)
  const onTick = useEffectEvent((next: Date) => {
    const before = shownNow.current
    shownNow.current = next
    if (clockMovedLeads(state.byId.values(), before, next, timezone)) router.refresh()
  })
  useEffect(() => onTick(now), [now])

  const sections = buildSections(state, holds, now, timezone)
  /** A capped list has more leads than are here; otherwise what is here counts. */
  const total = (section: SectionId) => {
    const here = sections[section].length
    return totals[section] > SECTION_LIMIT ? Math.max(totals[section], here) : here
  }

  // Next to the team's numbers, the lists say that they aren't the team's.
  const yours = scope === "team"
  const openLead = (id: string) =>
    setPanel((current) => ({
      open: true,
      // From the full list, the lead keeps the way back to it.
      section: current?.open ? current.section : null,
      leadId: id,
    }))
  const section = (id: SectionId) => (
    <ReminderSection
      section={id}
      leads={sections[id]}
      total={total(id)}
      yours={yours}
      onOpenLead={openLead}
      onShowAll={() => setPanel({ open: true, section: id, leadId: null })}
    />
  )

  const panelOpen = panel?.open ?? false
  const popupBusy = picker.popup ? saving.has(picker.popup.lead.id) : false
  const statusDialog = (
    <StatusDialog
      popup={picker.popup}
      timezone={timezone}
      busy={popupBusy}
      onClose={picker.closePopup}
      onSubmit={picker.submitPopup}
    />
  )

  return (
    <LeadDisplayContext value={{ now, timezone, showList: true }}>
      <LeadStatusContext value={{ pick: picker.pick, saving, canSendDemo: isAdmin }}>
        <div className={cn(GRID, sections.overdue.length === 0 && "xl:grid-cols-3")}>
          {sections.overdue.length > 0 && section("overdue")}
          {section("today")}
          {section("follow_up")}
          <RecentActivity calls={calls} onOpenLead={openLead} />
        </div>
        <DashboardPanel
          open={panelOpen}
          section={
            panel?.section
              ? {
                  id: panel.section,
                  leads: sections[panel.section],
                  total: total(panel.section),
                }
              : null
          }
          yours={yours}
          lead={(panel?.leadId && state.byId.get(panel.leadId)) || null}
          onClose={() => setPanel((current) => current && { ...current, open: false })}
          onOpenLead={openLead}
          onBack={() => setPanel((current) => current && { ...current, leadId: null })}
          renderDetails={(lead) => (
            <LeadDetails
              key={lead.id}
              lead={lead}
              timezone={timezone}
              stacked
              onSaveNotes={saveNotes}
              onSaveContact={saveContact}
            />
          )}
        >
          {panelOpen && picker.popup?.open && (
            // Base UI gives a nested dialog no backdrop, so the panel under the
            // pop-up would stay bright and clickable. Same look as the overlays
            // in components/ui.
            <div
              aria-hidden
              className="fixed inset-0 z-10 animate-in bg-black/30 fade-in-0"
              onClick={() => !popupBusy && picker.closePopup()}
            />
          )}
          {panelOpen && statusDialog}
        </DashboardPanel>
        {!panelOpen && statusDialog}
      </LeadStatusContext>
    </LeadDisplayContext>
  )
}

export function DashboardListsSkeleton() {
  return (
    <div className={cn(GRID, "xl:grid-cols-3")}>
      {[0, 1, 2].map((card) => (
        <Card key={card}>
          <CardHeader>
            <Skeleton className="h-6 w-40" />
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {[0, 1, 2].map((row) => (
              <Skeleton key={row} className="h-11 w-full" />
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
