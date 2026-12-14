"use client"

import { NoData } from "@/components/no-data"
import { StatusBadge } from "@/components/status-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { FieldText, isInteractiveTarget, PhoneLink } from "@/features/leads/components/lead-fields"
import type { FollowUpRow } from "@/lib/admin/follow-up-groups"
import { formatDay } from "@/lib/format-date"
import type { FollowUpState } from "@/lib/leads/reminder"
import { cn } from "@/lib/utils"

import type { TeamLead } from "../queries"

type Row = FollowUpRow<TeamLead>

/**
 * One person's follow-ups as a table, and as cards on phones. Read-only: a
 * click anywhere on a row opens the lead; the company is the button for the
 * keyboard and screen readers.
 */
export function FollowUpsTable({
  rows,
  labelledBy,
  onOpen,
}: {
  rows: readonly Row[]
  /** The id of the heading that says whose follow-ups these are. */
  labelledBy: string
  onOpen: (id: string) => void
}) {
  const openOnClick = (id: string) => (event: React.MouseEvent) => {
    if (!isInteractiveTarget(event.target)) onOpen(id)
  }

  return (
    <>
      {/* Desktop: table. Fixed widths, so the columns of all groups line up. */}
      <div className="hidden rounded-3xl border md:block">
        <Table className="min-w-4xl table-fixed" aria-labelledby={labelledBy}>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Company</TableHead>
              <TableHead className="w-36">Phone</TableHead>
              <TableHead className="w-32">Status</TableHead>
              <TableHead className="w-40">Demo sent</TableHead>
              <TableHead className="w-60 pr-4">Follow-up due</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow
                key={row.lead.id}
                className={cn("cursor-pointer", row.state === "upcoming" && "text-muted-foreground")}
                onClick={openOnClick(row.lead.id)}
              >
                <TableCell className="pl-4 whitespace-normal">
                  <OpenButton row={row} onOpen={onOpen} />
                </TableCell>
                <TableCell className="break-words whitespace-normal tabular-nums">
                  <FieldText value={row.lead.phone} />
                </TableCell>
                <TableCell>
                  <StatusBadge status={row.lead.status} />
                </TableCell>
                <TableCell>
                  <DemoSent lead={row.lead} />
                </TableCell>
                <TableCell className="pr-4">
                  <DueDay row={row} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile: cards */}
      <ul className="flex flex-col gap-3 md:hidden" aria-labelledby={labelledBy}>
        {rows.map((row) => (
          <li
            key={row.lead.id}
            className={cn(
              "flex cursor-pointer flex-col gap-3 rounded-3xl border p-4 text-sm",
              row.state === "upcoming" && "text-muted-foreground",
            )}
            onClick={openOnClick(row.lead.id)}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-1">
                <OpenButton row={row} onOpen={onOpen} />
                <PhoneLink phone={row.lead.phone} />
              </div>
              <StatusBadge status={row.lead.status} className="shrink-0" />
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              <dt className="text-muted-foreground">Demo sent</dt>
              <dd>
                <DemoSent lead={row.lead} />
              </dd>
              <dt className="text-muted-foreground">Follow-up due</dt>
              <dd>
                <DueDay row={row} />
              </dd>
            </dl>
          </li>
        ))}
      </ul>
    </>
  )
}

function OpenButton({ row, onOpen }: { row: Row; onOpen: (id: string) => void }) {
  return (
    <Button
      variant="link"
      className={cn(
        "h-auto max-w-full justify-start border-0 p-0 text-left font-medium break-words whitespace-normal",
        row.state === "upcoming" ? "text-muted-foreground" : "text-foreground",
      )}
      aria-haspopup="dialog"
      onClick={() => onOpen(row.lead.id)}
    >
      {row.lead.company}
    </Button>
  )
}

/** Both days are days in the lead owner's timezone (PRD §4.4). */
function DemoSent({ lead }: { lead: TeamLead }) {
  return lead.demo_sent_at ? <>{formatDay(lead.demo_sent_at, lead.owner.timezone)}</> : <NoData />
}

function DueDay({ row }: { row: Row }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {formatDay(row.followUpAt, row.lead.owner.timezone)}
      <StateBadge state={row.state} />
    </div>
  )
}

function StateBadge({ state }: { state: FollowUpState }) {
  if (state === "upcoming") return null
  return state === "overdue" ? (
    <Badge variant="destructive">Overdue</Badge>
  ) : (
    <Badge variant="secondary">Due</Badge>
  )
}
