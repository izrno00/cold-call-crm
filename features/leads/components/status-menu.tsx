"use client"

import { RiArrowDownSLine, RiCheckLine } from "@remixicon/react"

import { StatusBadge } from "@/components/status-badge"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Spinner } from "@/components/ui/spinner"
import { useTransientOpen } from "@/hooks/use-transient-open"
import { CALLER_STATUSES, LEAD_STATUS_LABEL, type LeadStatus } from "@/lib/status"

import type { LeadRow } from "../queries"
import { useLeadStatusActions } from "./lead-status-context"

/**
 * A lead's status badge, which is also its dropdown (PRD §4.1). Picking a
 * status is logging the call, so the current one is listed too: picking it
 * again counts as another call. Demo sent is the admin's and isn't a call, so
 * it has its own group. A sold lead or one in a pending transfer is read-only.
 */
export function StatusMenu({ lead }: { lead: LeadRow }) {
  const { pick, saving, canSendDemo } = useLeadStatusActions()
  const [open, setOpen] = useTransientOpen()

  const readOnlyReason =
    lead.status === "sold"
      ? "Sold leads can't be changed"
      : lead.pending_transfer_id !== null
        ? "In a pending transfer"
        : null
  if (readOnlyReason) {
    return (
      <span title={readOnlyReason} className="inline-flex">
        <StatusBadge status={lead.status} />
      </span>
    )
  }

  const busy = saving.has(lead.id)
  const item = (status: LeadStatus) => (
    <DropdownMenuItem key={status} onClick={() => pick(lead, status)}>
      <StatusBadge status={status} />
      {status === lead.status && (
        <RiCheckLine aria-label="Current status" className="ml-auto" />
      )}
    </DropdownMenuItem>
  )
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        disabled={busy}
        aria-label={`Status of ${lead.company}: ${LEAD_STATUS_LABEL[lead.status]}. Change status`}
        className="inline-flex items-center gap-0.5 rounded-4xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-wait"
      >
        <StatusBadge status={lead.status} />
        {busy ? (
          <Spinner aria-hidden className="size-3.5 text-muted-foreground" />
        ) : (
          <RiArrowDownSLine aria-hidden className="size-3.5 text-muted-foreground" />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Call result</DropdownMenuLabel>
          {CALLER_STATUSES.map(item)}
        </DropdownMenuGroup>
        {canSendDemo && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Not a call</DropdownMenuLabel>
              {item("demo_sent")}
            </DropdownMenuGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
