"use client"

import {
  RiArrowDownSLine,
  RiDeleteBinLine,
  RiEditLine,
  RiMoreLine,
  RiSendPlane2Line,
} from "@remixicon/react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useTransientOpen } from "@/hooks/use-transient-open"
import { sendingText } from "@/lib/transfers/summary"
import { cn } from "@/lib/utils"

import type { LeadRow } from "../queries"

export function detailsId(leadId: string) {
  return `lead-details-${leadId}`
}

/** The expand chevron and the ⋯ menu (Edit, Send, Delete) at the end of a row. */
export function LeadRowActions({
  lead,
  expanded,
  onToggleExpanded,
  onEdit,
  onSend,
  onDelete,
}: {
  lead: LeadRow
  expanded: boolean
  onToggleExpanded: () => void
  onEdit: () => void
  onSend: () => void
  onDelete: () => void
}) {
  const [open, setOpen] = useTransientOpen()
  // A lead in a pending transfer can't be changed until the transfer ends.
  const locked = lead.pending_transfer_id !== null
  const sold = lead.status === "sold"

  return (
    <div className="flex items-center justify-end gap-1">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-expanded={expanded}
        aria-controls={expanded ? detailsId(lead.id) : undefined}
        aria-label={`${expanded ? "Hide" : "Show"} details for ${lead.company}`}
        onClick={onToggleExpanded}
      >
        <RiArrowDownSLine
          aria-hidden
          className={cn("transition-transform", expanded && "rotate-180")}
        />
      </Button>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${lead.company}`} />
          }
        >
          <RiMoreLine aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem disabled={locked} onClick={onEdit}>
            <RiEditLine aria-hidden />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem disabled={locked || sold} onClick={onSend}>
            <RiSendPlane2Line aria-hidden />
            Send…
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" disabled={locked} onClick={onDelete}>
            <RiDeleteBinLine aria-hidden />
            Delete
          </DropdownMenuItem>
          {(locked || sold) && (
            <div className="px-3 py-2 text-xs text-muted-foreground">
              {locked ? sendingText(lead.sending_to) : "Sold leads can't be sent"}
            </div>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
