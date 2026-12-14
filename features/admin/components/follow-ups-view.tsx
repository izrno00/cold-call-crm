"use client"

import { RiCalendarCheckLine } from "@remixicon/react"

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { useRefreshOnReturn } from "@/hooks/use-refresh-on-return"

import type { TeamLead } from "../queries"
import { FollowUpsList } from "./follow-ups-list"

/** The admin's overview of the team's open follow-ups (PRD §9.3). */
export function FollowUpsView(props: {
  leads: readonly TeamLead[]
  userId: string
  serverNow: number
}) {
  useRefreshOnReturn()
  if (props.leads.length > 0) return <FollowUpsList {...props} />
  return (
    <Empty className="border border-dashed">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <RiCalendarCheckLine aria-hidden />
        </EmptyMedia>
        <EmptyTitle>No open follow-ups</EmptyTitle>
        <EmptyDescription>
          Leads show up here after their demo is sent, until the follow-up call.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
