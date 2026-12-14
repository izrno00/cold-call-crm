"use client"

import { useId, useState } from "react"

import { useNow } from "@/hooks/use-now"
import { useTransientState } from "@/hooks/use-transient-open"
import { followUpGroups, followUpSummary, type FollowUpGroup } from "@/lib/admin/follow-up-groups"

import type { TeamLead } from "../queries"
import { FollowUpPanel } from "./follow-up-panel"
import { FollowUpsTable } from "./follow-ups-table"

/**
 * Open follow-ups grouped by the lead's owner, with the panel that opens from
 * them. It takes everyone's or one person's. Nothing can be changed here.
 */
export function FollowUpsList({
  leads,
  userId,
  serverNow,
  title,
}: {
  leads: readonly TeamLead[]
  /** The admin, whose own group says "You" and comes first. */
  userId: string
  /** The time of the request (`lib/server-now.ts`). */
  serverNow: number
  /** The heading instead of the username, where all of them are one person's. */
  title?: string
}) {
  const now = useNow(serverNow)
  const groups = followUpGroups(leads, now, userId)

  // The panel closes when the page is hidden (guides/preserving-ui-state.md).
  const [openId, setOpenId] = useTransientState<string | null>(null)
  const opened = leads.find((lead) => lead.id === openId) ?? null
  // Its follow-up was closed meanwhile. Without this, the panel would open
  // again by itself if the lead came back.
  if (openId !== null && !opened) setOpenId(null)
  // The text stays while the panel slides out.
  const [shown, setShown] = useState<TeamLead | null>(null)
  if (opened && opened !== shown) setShown(opened)
  const panelLead = opened ?? shown

  return (
    <div className="flex flex-col gap-8">
      {groups.map((group) => (
        <FollowUpsSection
          key={group.owner.id}
          group={group}
          title={title ?? (group.owner.id === userId ? "You" : group.owner.username)}
          onOpen={setOpenId}
        />
      ))}
      <FollowUpPanel
        lead={panelLead}
        open={opened !== null}
        isOwn={panelLead?.owner.id === userId}
        now={now}
        onClose={() => setOpenId(null)}
      />
    </div>
  )
}

function FollowUpsSection({
  group,
  title,
  onOpen,
}: {
  group: FollowUpGroup<TeamLead>
  title: string
  onOpen: (id: string) => void
}) {
  const headingId = useId()
  return (
    <section className="flex flex-col gap-3" aria-labelledby={headingId}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id={headingId} className="font-heading text-base font-medium break-words">
          {title}
        </h2>
        <p className="text-sm text-muted-foreground tabular-nums">{followUpSummary(group.counts)}</p>
      </div>
      <FollowUpsTable rows={group.rows} labelledBy={headingId} onOpen={onOpen} />
    </section>
  )
}
