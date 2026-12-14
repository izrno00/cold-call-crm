"use client"

import { RiCloseLine, RiDownload2Line, RiGitMergeLine } from "@remixicon/react"
import Link from "next/link"
import { useEffect, useState } from "react"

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
import { SendingTo } from "@/features/leads/components/lead-sending"
import { cn } from "@/lib/utils"

import { formatDate, leadCountLabel } from "../format"
import type { ListSummary } from "../queries"
import { exportHref, MAX_LISTS_PER_ACTION } from "../schemas"
import { ListActionsMenu } from "./list-actions-menu"
import { MergeListsDialog } from "./merge-lists-dialog"
import { SentBy } from "./sent-by"

/** How long a freshly merged list stays highlighted. */
const HIGHLIGHT_MS = 4000

/** Lists table (desktop) / cards (mobile) with selection for Merge and Export. */
export function ListsView({ lists }: { lists: ListSummary[] }) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [mergeOpen, setMergeOpen] = useState(false)
  const [highlightId, setHighlightId] = useState<string | null>(null)

  // Lists deleted or merged meanwhile drop out of the selection.
  const selected = lists.filter((l) => picked.has(l.id))
  const allSelected = lists.length > 0 && selected.length === lists.length

  function toggle(id: string, checked: boolean) {
    setPicked((prev) => {
      const next = new Set(prev)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  function toggleAll(checked: boolean) {
    setPicked(checked ? new Set(lists.map((l) => l.id)) : new Set())
  }

  // Scroll the merged list into view, then fade the highlight out.
  useEffect(() => {
    if (!highlightId) return
    const target = [
      ...document.querySelectorAll<HTMLElement>(`[data-list-id="${highlightId}"]`),
    ].find((el) => el.offsetParent !== null)
    target?.scrollIntoView({ block: "nearest", behavior: "smooth" })
    const timer = setTimeout(() => setHighlightId(null), HIGHLIGHT_MS)
    return () => clearTimeout(timer)
  }, [highlightId])

  const rowClass = (id: string) =>
    cn(
      "transition-colors duration-700",
      highlightId === id && "bg-primary/10 hover:bg-primary/10"
    )

  return (
    <div className="flex flex-col gap-3">
      {selected.length > 0 && (
        <SelectionBar
          count={selected.length}
          canMerge={selected.length >= 2 && selected.length <= MAX_LISTS_PER_ACTION}
          exportUrl={exportHref(selected.map((l) => l.id))}
          onMerge={() => setMergeOpen(true)}
          onClear={() => setPicked(new Set())}
        />
      )}

      {/* Desktop: table */}
      <div className="hidden rounded-3xl border md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 pl-4">
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={toggleAll}
                  aria-label="Select all lists"
                />
              </TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Leads</TableHead>
              <TableHead>Added</TableHead>
              <TableHead className="pr-4 text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lists.map((list) => (
              <TableRow
                key={list.id}
                data-list-id={list.id}
                data-state={picked.has(list.id) ? "selected" : undefined}
                className={rowClass(list.id)}
              >
                <TableCell className="pl-4">
                  <Checkbox
                    checked={picked.has(list.id)}
                    onCheckedChange={(checked) => toggle(list.id, checked)}
                    aria-label={`Select ${list.name}`}
                  />
                </TableCell>
                <TableCell className="max-w-md">
                  <ListName list={list} />
                </TableCell>
                <TableCell>{list.leadCount}</TableCell>
                <TableCell className="text-muted-foreground">
                  {formatDate(list.createdAt)}
                </TableCell>
                <TableCell className="pr-4">
                  <div className="flex justify-end">
                    <ListActionsMenu list={list} />
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile: cards */}
      <ul className="flex flex-col gap-3 md:hidden">
        {lists.map((list) => (
          <li
            key={list.id}
            data-list-id={list.id}
            className={cn(
              "flex items-start gap-3 rounded-3xl border p-4",
              picked.has(list.id) && "bg-muted",
              rowClass(list.id)
            )}
          >
            <Checkbox
              className="mt-1"
              checked={picked.has(list.id)}
              onCheckedChange={(checked) => toggle(list.id, checked)}
              aria-label={`Select ${list.name}`}
            />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <ListName list={list} />
              <span className="text-sm text-muted-foreground">
                {leadCountLabel(list.leadCount)} · Added {formatDate(list.createdAt)}
              </span>
            </div>
            <ListActionsMenu list={list} />
          </li>
        ))}
      </ul>

      <MergeListsDialog
        lists={selected}
        open={mergeOpen && selected.length >= 2}
        onOpenChange={setMergeOpen}
        onMerged={(id) => {
          setMergeOpen(false)
          setPicked(new Set())
          setHighlightId(id)
        }}
      />
    </div>
  )
}

/** "N selected · Merge · Export · Clear". Sticks to the bottom on mobile. */
function SelectionBar({
  count,
  canMerge,
  exportUrl,
  onMerge,
  onClear,
}: {
  count: number
  canMerge: boolean
  exportUrl: string
  onMerge: () => void
  onClear: () => void
}) {
  return (
    <div
      role="toolbar"
      aria-label="Selected lists"
      className="z-10 flex flex-wrap items-center gap-1.5 rounded-3xl border bg-background p-2 pl-4 shadow-sm max-md:sticky max-md:bottom-4 max-md:order-last"
    >
      <span className="mr-auto text-sm font-medium">{count} selected</span>
      <Button
        size="sm"
        onClick={onMerge}
        disabled={!canMerge}
        title={canMerge ? undefined : "Select 2 or more lists to merge"}
      >
        <RiGitMergeLine aria-hidden data-icon="inline-start" />
        Merge
      </Button>
      {/* A plain link: the route handler answers with a file download. */}
      <Button size="sm" variant="outline" render={<a href={exportUrl} />} nativeButton={false}>
        <RiDownload2Line aria-hidden data-icon="inline-start" />
        Export
      </Button>
      <Button size="sm" variant="ghost" onClick={onClear} className="max-sm:px-2">
        <RiCloseLine aria-hidden data-icon="inline-start" />
        {/* Icon only on phones, so the bar fits on one line. */}
        <span className="max-sm:sr-only">Clear</span>
      </Button>
    </div>
  )
}

/** Name link plus the muted "Sent by" label with the sender's note, and "Sending to". */
function ListName({ list }: { list: ListSummary }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <Link href={`/lists/${list.id}`} className="font-medium break-words hover:underline">
        {list.name}
      </Link>
      {/* A note can be long; the list's own page shows all of it. */}
      <SentBy list={list} noteClassName="line-clamp-2 whitespace-normal" />
      {list.sending && <SendingTo username={list.sending.to} />}
    </div>
  )
}
