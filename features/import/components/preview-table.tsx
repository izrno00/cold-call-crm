"use client"

import { RiArrowLeftSLine, RiArrowRightSLine } from "@remixicon/react"
import { useId, useState } from "react"

import { LeadWebsiteBadges } from "@/components/lead-website-badges"
import { NoData } from "@/components/no-data"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { autoSkipLabel, canImport, type AnalyzedRow } from "@/lib/csv/import-plan"

export const PREVIEW_PAGE_SIZE = 50

type Props = {
  rows: AnalyzedRow[]
  isIncluded: (row: AnalyzedRow) => boolean
  onToggle: (rowNumbers: number[], include: boolean) => void
  /** The Skipped tab shows each row's reason. */
  showReason: boolean
  /** Duplicate check still running: rows that may change show a spinner. */
  checking: boolean
  username: string
  emptyText: string
}

function Text({ value }: { value: string | null }) {
  return value ? <>{value}</> : <NoData />
}

function Reason({ row, username }: { row: AnalyzedRow; username: string }) {
  const label = autoSkipLabel(row, username)
  return label ? <span className="text-muted-foreground">{label}</span> : null
}

function Checking() {
  return (
    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
      <Spinner className="size-3.5" aria-label="Checking for duplicates" />
    </span>
  )
}

/** One tab of the import preview: a table on desktop, cards on mobile. */
export function PreviewTable({
  rows,
  isIncluded,
  onToggle,
  showReason,
  checking,
  username,
  emptyText,
}: Props) {
  const selectAllId = useId()
  const [page, setPage] = useState(1)
  const pages = Math.max(1, Math.ceil(rows.length / PREVIEW_PAGE_SIZE))
  const current = Math.min(page, pages)
  const visible = rows.slice(
    (current - 1) * PREVIEW_PAGE_SIZE,
    current * PREVIEW_PAGE_SIZE
  )

  const selectable = rows.filter(canImport)
  const selected = selectable.filter(isIncluded).length
  const allChecked = selectable.length > 0 && selected === selectable.length
  const toggleAll = () =>
    onToggle(
      selectable.map((r) => r.rowNumber),
      !allChecked
    )

  if (rows.length === 0) {
    return (
      <p className="rounded-3xl border border-dashed p-6 text-center text-sm text-muted-foreground">
        {emptyText}
      </p>
    )
  }

  const statusCell = (row: AnalyzedRow) =>
    showReason ? (
      <Reason row={row} username={username} />
    ) : checking ? (
      <Checking />
    ) : null

  return (
    <div className="flex flex-col gap-3">
      {/* Desktop: table */}
      <div className="hidden rounded-3xl border md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 pl-4">
                <Checkbox
                  checked={allChecked}
                  onCheckedChange={toggleAll}
                  disabled={selectable.length === 0}
                  aria-label="Select all rows in this tab"
                />
              </TableHead>
              <TableHead className="w-12">#</TableHead>
              <TableHead>Company</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead>Website</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>City</TableHead>
              <TableHead className="pr-4">
                {showReason ? "Reason" : <span className="sr-only">Status</span>}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((row) => (
              <TableRow
                key={row.rowNumber}
                data-state={isIncluded(row) ? "selected" : undefined}
              >
                <TableCell className="pl-4">
                  <Checkbox
                    checked={isIncluded(row)}
                    onCheckedChange={(checked) => onToggle([row.rowNumber], checked)}
                    disabled={!canImport(row)}
                    aria-label={`Import row ${row.rowNumber}`}
                  />
                </TableCell>
                <TableCell className="text-muted-foreground tabular-nums">
                  {row.rowNumber}
                </TableCell>
                <TableCell className="max-w-56 font-medium whitespace-normal">
                  <Text value={row.draft.company || null} />
                </TableCell>
                <TableCell>
                  <Text value={row.draft.phone} />
                </TableCell>
                <TableCell>
                  <LeadWebsiteBadges
                    websiteKind={row.draft.website_kind}
                    websiteUrl={row.draft.website_url}
                    bookingUrl={row.draft.booking_url}
                  />
                </TableCell>
                <TableCell className="max-w-40 truncate">
                  <Text value={row.draft.type} />
                </TableCell>
                <TableCell>
                  <Text value={row.draft.city} />
                </TableCell>
                <TableCell className="max-w-64 pr-4 whitespace-normal">
                  {statusCell(row)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile: cards */}
      <div className="flex items-center gap-2 px-1 md:hidden">
        <Checkbox
          id={selectAllId}
          checked={allChecked}
          onCheckedChange={toggleAll}
          disabled={selectable.length === 0}
        />
        <label htmlFor={selectAllId} className="text-sm">
          Select all
        </label>
      </div>
      <ul className="flex flex-col gap-3 md:hidden">
        {visible.map((row) => (
          <li key={row.rowNumber} className="flex items-start gap-3 rounded-3xl border p-4">
            <Checkbox
              className="mt-0.5"
              checked={isIncluded(row)}
              onCheckedChange={(checked) => onToggle([row.rowNumber], checked)}
              disabled={!canImport(row)}
              aria-label={`Import row ${row.rowNumber}`}
            />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0 font-medium break-words">
                  <Text value={row.draft.company || null} />
                </span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  Row {row.rowNumber}
                </span>
              </div>
              <span className="text-sm">
                <Text value={row.draft.phone} />
              </span>
              <LeadWebsiteBadges
                websiteKind={row.draft.website_kind}
                websiteUrl={row.draft.website_url}
                bookingUrl={row.draft.booking_url}
              />
              <span className="text-sm text-muted-foreground">
                {[row.draft.type, row.draft.city].filter(Boolean).join(" · ") || "No data"}
              </span>
              {statusCell(row) && <span className="text-sm">{statusCell(row)}</span>}
            </div>
          </li>
        ))}
      </ul>

      {pages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setPage(current - 1)}
            disabled={current === 1}
          >
            <RiArrowLeftSLine aria-hidden data-icon="inline-start" />
            Previous
          </Button>
          <span className="text-sm text-muted-foreground tabular-nums">
            {(current - 1) * PREVIEW_PAGE_SIZE + 1}–
            {Math.min(current * PREVIEW_PAGE_SIZE, rows.length)} of {rows.length}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setPage(current + 1)}
            disabled={current === pages}
          >
            Next
            <RiArrowRightSLine aria-hidden data-icon="inline-end" />
          </Button>
        </div>
      )}
    </div>
  )
}
