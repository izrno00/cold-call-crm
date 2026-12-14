"use client"

import { RiInboxLine } from "@remixicon/react"
import { useRouter } from "next/navigation"
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react"

import { Badge } from "@/components/ui/badge"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { StatusDialogs } from "@/features/leads/components/status-dialogs"
import { useStatusPicker } from "@/features/leads/components/use-status-picker"
import { useNow } from "@/hooks/use-now"
import { useRefreshOnReturn } from "@/hooks/use-refresh-on-return"
import {
  parseQueueTab,
  QUEUE_LIMIT,
  QUEUE_TABS,
  queueRows,
  queueSearch,
  type QueueTab,
  type SavedChange,
} from "@/lib/admin/queue"
import { LEAD_STATUS_LABEL } from "@/lib/status"
import { cn } from "@/lib/utils"

import type { TeamLead } from "../queries"
import { QueueCard } from "./queue-card"

const EMPTY: Record<QueueTab, { title: string; text: string }> = {
  demo_awaiting: {
    title: "No demos to make",
    text: "Leads that agreed to a demo show up here.",
  },
  pending_payment: {
    title: "No payments to wait for",
    text: "Leads that agreed to buy show up here.",
  },
  demo_sent: {
    title: "No open follow-ups",
    text: "Leads stay here after their demo is sent, until the follow-up call.",
  },
}

type Saved = ReadonlyMap<string, SavedChange<TeamLead>>

/**
 * The leads of the whole team that wait for the admin (PRD §9.4). They come from
 * the server; what the admin saves is laid over them until the server's newer
 * copy arrives (`queueRows`), so a lead that was handled leaves its tab at once.
 * Every saved change, and its Undo, reloads the page's data and the sidebar's count.
 */
export function QueueView({
  tab,
  leads,
  counts,
  userId,
  timezone,
  serverNow,
}: {
  tab: QueueTab
  leads: readonly TeamLead[]
  counts: Record<QueueTab, number>
  /** The admin, whose own leads say "You". */
  userId: string
  timezone: string
  /** The time of the request (`lib/server-now.ts`). */
  serverNow: number
}) {
  const router = useRouter()
  useRefreshOnReturn()
  const now = useNow(serverNow)
  const [loading, startLoading] = useTransition()
  // The tabs show a click at once, before its leads arrive.
  const [shownTab, setShownTab] = useOptimistic(tab)
  const [saved, setSaved] = useState<Saved>(new Map())
  const rows = queueRows(leads, saved, tab)

  // What the callbacks below read: an Undo can run long after the render that made it.
  const latest = useRef({ leads, rows })
  useEffect(() => {
    latest.current = { leads, rows }
  })

  const picker = useStatusPicker<TeamLead>({
    getRow: (id) => latest.current.rows.find((lead) => lead.id === id),
    patchLead: (id, patch) => {
      const lead = latest.current.leads.find((other) => other.id === id)
      if (!lead) return
      setSaved((current) =>
        new Map(current).set(id, { replaces: lead.status_changed_at, patch }),
      )
    },
    // `onSaved` always reloads the page on screen, this one or another.
    isHidden: () => false,
    refreshPage: () => {},
    onSaved: (id, change) => {
      if (change === "undo") {
        // The lead is as it was before, so nothing covers the server's copy.
        setSaved((current) => {
          const next = new Map(current)
          next.delete(id)
          return next
        })
      }
      router.refresh()
    },
    // The caller has changed the lead, say: show where it is now.
    onRefused: () => router.refresh(),
  })

  function changeTab(next: QueueTab) {
    startLoading(() => {
      setShownTab(next)
      router.push(`/admin/queue${queueSearch(next)}`, { scroll: false })
    })
  }

  // Leads that were just handled are still in the server's count.
  const count = (value: QueueTab) =>
    value === tab ? counts[value] - (leads.length - rows.length) : counts[value]

  return (
    <Tabs
      value={shownTab}
      onValueChange={(value) => changeTab(parseQueueTab(value))}
      className="gap-4"
    >
      <TabsList aria-label="Leads waiting" className="w-full sm:w-fit">
        {QUEUE_TABS.map((value) => (
          // Three names and counts just fit on a phone, so there the count is a plain number.
          <TabsTrigger key={value} value={value} className="gap-1.5 px-1 text-xs sm:px-3 sm:text-sm">
            {LEAD_STATUS_LABEL[value]}
            <Badge
              variant="secondary"
              className="bg-transparent px-0 tabular-nums sm:bg-secondary sm:px-1.5"
            >
              {count(value)}
            </Badge>
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent
        value={shownTab}
        aria-busy={loading}
        className={cn("flex flex-col gap-4 transition-opacity", loading && "opacity-50")}
      >
        {rows.length === 0 ? (
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <RiInboxLine aria-hidden />
              </EmptyMedia>
              <EmptyTitle>{EMPTY[tab].title}</EmptyTitle>
              <EmptyDescription>{EMPTY[tab].text}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="flex flex-col gap-4">
            {rows.map((lead) => (
              <li key={lead.id}>
                <QueueCard
                  lead={lead}
                  tab={tab}
                  isOwn={lead.owner.id === userId}
                  now={now}
                  timezone={timezone}
                  saving={picker.saving.has(lead.id)}
                  onAction={(action) => picker.pick(lead, action)}
                />
              </li>
            ))}
          </ul>
        )}
        {counts[tab] > QUEUE_LIMIT && (
          <p className="text-center text-muted-foreground">
            Showing the {QUEUE_LIMIT} that have waited the longest.
          </p>
        )}
      </TabsContent>
      <StatusDialogs
        picker={picker}
        timezone={timezone}
        callerOf={(lead) => (lead.owner.id === userId ? null : lead.owner)}
      />
    </Tabs>
  )
}
