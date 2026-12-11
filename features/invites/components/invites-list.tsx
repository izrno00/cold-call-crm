import { RiMailLine } from "@remixicon/react"
import { io } from "next/cache"

import { Badge } from "@/components/ui/badge"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { relativeTime } from "@/lib/relative-time"

import { listInvites, type InviteRow } from "../queries"
import { INVITE_LINK_HOURS } from "../schemas"
import { InviteActions } from "./invite-actions"

const STATUS = {
  pending: { label: "Pending", variant: "secondary" },
  accepted: { label: "Accepted", variant: "default" },
  revoked: { label: "Revoked", variant: "outline" },
} as const

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Europe/Zagreb",
})

type Row = InviteRow & { sent: string; expired: boolean; resolved: string | null }

export async function InvitesList() {
  const invites = await listInvites()
  await io()
  const now = new Date()

  if (invites.length === 0) {
    return (
      <Empty className="border border-dashed">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <RiMailLine aria-hidden />
          </EmptyMedia>
          <EmptyTitle>No invites yet</EmptyTitle>
          <EmptyDescription>Invites you send show up here.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  const rows: Row[] = invites.map((invite) => {
    const sentAt = new Date(invite.last_sent_at)
    const resolvedAt = invite.accepted_at ?? invite.revoked_at
    return {
      ...invite,
      sent: relativeTime(sentAt, now),
      expired:
        invite.status === "pending" &&
        now.getTime() - sentAt.getTime() > INVITE_LINK_HOURS * 3600 * 1000,
      resolved: resolvedAt ? dateFormat.format(new Date(resolvedAt)) : null,
    }
  })

  return (
    <>
      {/* Desktop: table */}
      <div className="hidden rounded-3xl border md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Email</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Sent</TableHead>
              <TableHead>Accepted / revoked</TableHead>
              <TableHead className="pr-4 text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="pl-4 font-medium">{row.email}</TableCell>
                <TableCell>
                  <StatusBadge status={row.status} />
                </TableCell>
                <TableCell>
                  <SentText row={row} />
                </TableCell>
                <TableCell>
                  <Resolved value={row.resolved} />
                </TableCell>
                <TableCell className="pr-4">
                  <div className="flex justify-end">
                    {row.status === "pending" && (
                      <InviteActions id={row.id} email={row.email} />
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile: cards */}
      <ul className="flex flex-col gap-3 md:hidden">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-col gap-2 rounded-3xl border p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-medium break-all">{row.email}</span>
              <StatusBadge status={row.status} />
            </div>
            <div className="flex flex-col gap-0.5 text-sm">
              <span>
                Sent <SentText row={row} />
              </span>
              {row.resolved && (
                <span className="text-muted-foreground">
                  {row.status === "accepted" ? "Accepted" : "Revoked"}{" "}
                  {row.resolved}
                </span>
              )}
            </div>
            {row.status === "pending" && (
              <div className="-ml-3">
                <InviteActions id={row.id} email={row.email} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}

function StatusBadge({ status }: { status: InviteRow["status"] }) {
  const { label, variant } = STATUS[status]
  return <Badge variant={variant}>{label}</Badge>
}

function SentText({ row }: { row: Row }) {
  return (
    <span className="text-muted-foreground">
      {row.sent}
      {row.expired && " · link expired"}
    </span>
  )
}

function Resolved({ value }: { value: string | null }) {
  return value ? (
    <span className="text-muted-foreground">{value}</span>
  ) : (
    <span className="text-muted-foreground">No data</span>
  )
}
