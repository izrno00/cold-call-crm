"use client"

import { RiArrowDownLine, RiArrowUpLine, RiExpandUpDownLine } from "@remixicon/react"
import {
  createColumnHelper,
  metaHelper,
  rowExpandingFeature,
  rowSelectionFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type CellData,
  type Column,
  type ExpandedState,
  type RowSelectionState,
  type SortingState,
} from "@tanstack/react-table"
import { Fragment } from "react"

import { LeadWebsiteBadges } from "@/components/lead-website-badges"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type { LeadSort, LeadView, SortDir } from "@/lib/leads/view"
import { cn } from "@/lib/utils"

import type { LeadRow } from "../queries"
import { LeadCalls } from "./lead-calls"
import { FieldText, GoogleLink, isInteractiveTarget } from "./lead-fields"
import { LeadListLink } from "./lead-list-link"
import { LeadOpenState } from "./lead-open-state"
import { LeadReminder } from "./lead-reminder"
import { LeadRowActions } from "./lead-row-actions"
import { LeadSending } from "./lead-sending"
import { StatusMenu } from "./status-menu"

// Filtering, sorting and paging happen on the server, so only the state
// features are registered, not the row models.
const features = tableFeatures({
  rowSortingFeature,
  rowSelectionFeature,
  rowExpandingFeature,
  columnMeta: metaHelper<{ className?: string }>(),
})
type Features = typeof features

/** Second line of a cell, e.g. the type under the company. */
function SubText({ value }: { value: string | null }) {
  if (!value) return null
  return <div className="text-xs text-muted-foreground">{value}</div>
}

function SortHeader<TValue extends CellData>({
  column,
  label,
}: {
  column: Column<Features, LeadRow, TValue>
  label: string
}) {
  const sorted = column.getIsSorted()
  const Icon =
    sorted === "asc"
      ? RiArrowUpLine
      : sorted === "desc"
        ? RiArrowDownLine
        : RiExpandUpDownLine
  return (
    <Button
      variant="ghost"
      size="sm"
      className="-ml-3"
      onClick={column.getToggleSortingHandler()}
    >
      {label}
      <Icon
        aria-hidden
        data-icon="inline-end"
        className={cn(!sorted && "text-muted-foreground/60")}
      />
    </Button>
  )
}

const helper = createColumnHelper<Features, LeadRow>()

// The ids of sortable columns are `LeadSort` values.
const columns = helper.columns([
  helper.display({
    id: "select",
    header: ({ table }) => (
      <Checkbox
        checked={table.getIsAllRowsSelected()}
        onCheckedChange={(checked) => table.toggleAllRowsSelected(checked)}
        aria-label="Select all leads on this page"
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        checked={row.getIsSelected()}
        onCheckedChange={(checked) => row.toggleSelected(checked)}
        aria-label={`Select ${row.original.company}`}
      />
    ),
    meta: { className: "w-10 pl-4" },
  }),
  helper.accessor("company", {
    id: "company" satisfies LeadSort,
    header: ({ column }) => <SortHeader column={column} label="Company" />,
    cell: ({ row }) => (
      <>
        <div className="font-medium">{row.original.company}</div>
        <SubText value={row.original.type} />
        <LeadListLink lead={row.original} />
      </>
    ),
    sortDescFirst: false,
    meta: { className: "min-w-48 max-w-72 whitespace-normal" },
  }),
  helper.accessor("phone", {
    header: "Phone",
    cell: ({ row }) => (
      <>
        <FieldText value={row.original.phone} />
        <LeadOpenState lead={row.original} />
      </>
    ),
    enableSorting: false,
  }),
  helper.accessor("website_kind", {
    header: "Website",
    cell: ({ row }) => (
      <LeadWebsiteBadges
        websiteKind={row.original.website_kind}
        websiteUrl={row.original.website_url}
        bookingUrl={row.original.booking_url}
      />
    ),
    enableSorting: false,
  }),
  helper.accessor("owner_name", {
    header: "Owner name",
    cell: ({ row }) => <FieldText value={row.original.owner_name} />,
    enableSorting: false,
    meta: { className: "max-w-48 whitespace-normal" },
  }),
  helper.accessor("city", {
    id: "city" satisfies LeadSort,
    header: ({ column }) => <SortHeader column={column} label="City" />,
    cell: ({ row }) => (
      <>
        <FieldText value={row.original.city} />
        <SubText value={row.original.country} />
      </>
    ),
    sortDescFirst: false,
  }),
  helper.accessor("status", {
    id: "status" satisfies LeadSort,
    header: ({ column }) => <SortHeader column={column} label="Status" />,
    cell: ({ row }) => (
      <div className="flex flex-col items-start gap-1">
        <StatusMenu lead={row.original} />
        <LeadSending lead={row.original} />
        <LeadReminder lead={row.original} />
      </div>
    ),
    sortDescFirst: false,
  }),
  helper.accessor("last_call_at", {
    id: "last_call" satisfies LeadSort,
    header: ({ column }) => <SortHeader column={column} label="Calls" />,
    cell: ({ row }) => (
      <div className="flex items-center justify-between gap-2">
        <LeadCalls lead={row.original} stacked />
        <GoogleLink lead={row.original} />
      </div>
    ),
    // Most recent call first.
    sortDescFirst: true,
    meta: { className: "min-w-40 whitespace-normal pr-4" },
  }),
])

const SORTABLE: ReadonlySet<LeadSort> = new Set(["company", "city", "status", "last_call"])

const ARIA_SORT = { asc: "ascending", desc: "descending" } as const

/** The lead table from `md` up (PRD §7.3 "Desktop columns"). */
export function LeadsDataTable({
  rows,
  view,
  selectedIds,
  expandedId,
  onSelectionChange,
  onSortChange,
  onExpandedChange,
  onEdit,
  onSend,
  onDelete,
  renderDetails,
}: {
  rows: readonly LeadRow[]
  view: LeadView
  selectedIds: RowSelectionState
  /** The one open row, if any. */
  expandedId: string | null
  onSelectionChange: (ids: RowSelectionState) => void
  onSortChange: (sort: LeadSort, dir: SortDir) => void
  onExpandedChange: (id: string | null) => void
  onEdit: (lead: LeadRow) => void
  onSend: (lead: LeadRow) => void
  onDelete: (lead: LeadRow) => void
  renderDetails: (lead: LeadRow) => React.ReactNode
}) {
  // Date added and callback time have no column; the Sort menu shows those.
  const sorting: SortingState = SORTABLE.has(view.sort)
    ? [{ id: view.sort, desc: view.dir === "desc" }]
    : []

  const expanded: ExpandedState = expandedId ? { [expandedId]: true } : {}

  const table = useTable({
    features,
    columns,
    data: rows,
    getRowId: (row) => row.id,
    manualSorting: true,
    enableMultiSort: false,
    manualExpanding: true,
    getRowCanExpand: () => true,
    state: { sorting, rowSelection: selectedIds, expanded },
    // One row at a time: the newly opened row replaces the old one.
    onExpandedChange: (updater) => {
      const next = typeof updater === "function" ? updater(expanded) : updater
      const open = next === true ? [] : Object.keys(next).filter((id) => next[id])
      onExpandedChange(open.find((id) => id !== expandedId) ?? null)
    },
    onSortingChange: (updater) => {
      const [next] = typeof updater === "function" ? updater(sorting) : updater
      // The third click on a header goes back to the file order.
      if (next) onSortChange(next.id as LeadSort, next.desc ? "desc" : "asc")
      else onSortChange("added", "asc")
    },
    onRowSelectionChange: (updater) =>
      onSelectionChange(typeof updater === "function" ? updater(selectedIds) : updater),
  })

  return (
    <div className="rounded-3xl border">
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => {
                const sorted = header.column.getIsSorted()
                return (
                  <TableHead
                    key={header.id}
                    className={header.column.columnDef.meta?.className}
                    aria-sort={sorted ? ARIA_SORT[sorted] : undefined}
                  >
                    <table.FlexRender header={header} />
                  </TableHead>
                )
              })}
              <TableHead className="w-20 pr-4">
                <span className="sr-only">Details and actions</span>
              </TableHead>
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <Fragment key={row.id}>
              <TableRow
                data-lead={row.id}
                data-state={row.getIsSelected() ? "selected" : undefined}
                // Below the sticky header when a link scrolls here.
                className="scroll-mt-18 cursor-pointer"
                onClick={(event) => {
                  // Clicks inside a menu or dialog bubble up through portals.
                  if (!event.currentTarget.contains(event.target as Node)) return
                  if (isInteractiveTarget(event.target)) return
                  row.toggleExpanded()
                }}
              >
                {row.getAllCells().map((cell) => (
                  <TableCell key={cell.id} className={cell.column.columnDef.meta?.className}>
                    <table.FlexRender cell={cell} />
                  </TableCell>
                ))}
                <TableCell className="pr-4">
                  <LeadRowActions
                    lead={row.original}
                    expanded={row.getIsExpanded()}
                    onToggleExpanded={() => row.toggleExpanded()}
                    onEdit={() => onEdit(row.original)}
                    onSend={() => onSend(row.original)}
                    onDelete={() => onDelete(row.original)}
                  />
                </TableCell>
              </TableRow>
              {row.getIsExpanded() && (
                <TableRow className="bg-muted/30 hover:bg-muted/30">
                  <TableCell colSpan={row.getAllCells().length + 1} className="whitespace-normal px-4 py-4">
                    {renderDetails(row.original)}
                  </TableCell>
                </TableRow>
              )}
            </Fragment>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
