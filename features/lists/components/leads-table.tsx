import { RiGroupLine } from "@remixicon/react"

import { LeadWebsiteBadges } from "@/components/lead-website-badges"
import { NoData } from "@/components/no-data"
import { StatusBadge } from "@/components/status-badge"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

import type { LeadRow } from "../queries"
import { LEADS_PAGE_SIZE } from "../schemas"

export function pageCount(total: number) {
  return Math.max(1, Math.ceil(total / LEADS_PAGE_SIZE))
}

function Text({ value }: { value: string | null }) {
  return value ? <>{value}</> : <NoData />
}

function Phone({ value }: { value: string | null }) {
  if (!value) return <NoData />
  // A tap-to-call link on phones; plain text on desktop.
  return (
    <>
      <a href={`tel:${value.replace(/[^\d+]/g, "")}`} className="underline md:hidden">
        {value}
      </a>
      <span className="hidden md:inline">{value}</span>
    </>
  )
}

/** Read-only for now; M3 replaces it with the full lead table. */
export function LeadsTable({
  listId,
  rows,
  page,
  total,
  emptyAction,
}: {
  listId: string
  rows: LeadRow[]
  page: number
  total: number
  /** Shown in the empty state (the Import button). */
  emptyAction?: React.ReactNode
}) {
  if (total === 0) {
    return (
      <Empty className="border border-dashed">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <RiGroupLine aria-hidden />
          </EmptyMedia>
          <EmptyTitle>No leads in this list yet</EmptyTitle>
          <EmptyDescription>
            Leads you import or add show up here.
          </EmptyDescription>
        </EmptyHeader>
        {emptyAction && <EmptyContent>{emptyAction}</EmptyContent>}
      </Empty>
    )
  }

  return (
    <>
      {/* Desktop: table */}
      <div className="hidden rounded-3xl border md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Company</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead>Website</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>City</TableHead>
              <TableHead className="pr-4">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((lead) => (
              <TableRow key={lead.id}>
                <TableCell className="max-w-64 pl-4 font-medium whitespace-normal">
                  {lead.company}
                </TableCell>
                <TableCell>
                  <Phone value={lead.phone} />
                </TableCell>
                <TableCell>
                  <LeadWebsiteBadges
                    websiteKind={lead.website_kind}
                    websiteUrl={lead.website_url}
                    bookingUrl={lead.booking_url}
                  />
                </TableCell>
                <TableCell>
                  <Text value={lead.type} />
                </TableCell>
                <TableCell>
                  <Text value={lead.city} />
                </TableCell>
                <TableCell className="pr-4">
                  <StatusBadge status={lead.status} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile: cards */}
      <ul className="flex flex-col gap-3 md:hidden">
        {rows.map((lead) => (
          <li key={lead.id} className="flex flex-col gap-2 rounded-3xl border p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-medium break-words">{lead.company}</span>
              <StatusBadge status={lead.status} />
            </div>
            <div className="text-sm">
              <Phone value={lead.phone} />
            </div>
            <LeadWebsiteBadges
              websiteKind={lead.website_kind}
              websiteUrl={lead.website_url}
              bookingUrl={lead.booking_url}
            />
            <div className="text-sm text-muted-foreground">
              {[lead.type, lead.city].filter(Boolean).join(" · ") || "No data"}
            </div>
          </li>
        ))}
      </ul>

      <LeadsPagination listId={listId} page={page} total={total} />
    </>
  )
}

/** Page numbers to show: first, last, and one either side of the current. */
function visiblePages(page: number, pages: number): (number | "gap")[] {
  const set = new Set([1, pages, page - 1, page, page + 1])
  const sorted = [...set].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b)
  const out: (number | "gap")[] = []
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) out.push("gap")
    out.push(n)
  })
  return out
}

function LeadsPagination({
  listId,
  page,
  total,
}: {
  listId: string
  page: number
  total: number
}) {
  const pages = pageCount(total)
  const href = (n: number) => (n === 1 ? `/lists/${listId}` : `/lists/${listId}?page=${n}`)
  const from = (page - 1) * LEADS_PAGE_SIZE + 1
  const to = Math.min(page * LEADS_PAGE_SIZE, total)

  return (
    <div className="flex flex-col items-center gap-2">
      <p className="text-sm text-muted-foreground">
        {from}–{to} of {total}
      </p>
      {pages > 1 && (
        <Pagination>
          <PaginationContent>
            {page > 1 && (
              <PaginationItem>
                <PaginationPrevious href={href(page - 1)} />
              </PaginationItem>
            )}
            {visiblePages(page, pages).map((n, i) =>
              n === "gap" ? (
                <PaginationItem key={`gap-${i}`}>
                  <PaginationEllipsis />
                </PaginationItem>
              ) : (
                <PaginationItem key={n}>
                  <PaginationLink href={href(n)} isActive={n === page}>
                    {n}
                  </PaginationLink>
                </PaginationItem>
              )
            )}
            {page < pages && (
              <PaginationItem>
                <PaginationNext href={href(page + 1)} />
              </PaginationItem>
            )}
          </PaginationContent>
        </Pagination>
      )}
    </div>
  )
}
