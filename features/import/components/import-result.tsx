import { RiCheckboxCircleLine, RiCloseLine, RiFileTextLine } from "@remixicon/react"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { formatDate } from "@/features/lists/format"

import type { ImportSummary } from "../queries"
import { SkippedRowsSheet } from "./skipped-rows-sheet"

const number = new Intl.NumberFormat("en-GB")

/** "58 leads imported · 1 duplicate skipped · 2 skipped (no phone/closed)". */
export function importCountsLine(s: ImportSummary, verbose = true) {
  const parts = [
    `${number.format(s.importedCount)} ${s.importedCount === 1 ? "lead" : "leads"} imported`,
  ]
  if (s.duplicateCount > 0 || verbose) {
    parts.push(
      `${number.format(s.duplicateCount)} ${s.duplicateCount === 1 ? "duplicate" : "duplicates"} skipped`
    )
  }
  if (s.invalidCount > 0 || verbose) {
    parts.push(`${number.format(s.invalidCount)} skipped (no phone/closed)`)
  }
  if (s.untickedCount > 0) parts.push(`${number.format(s.untickedCount)} unticked`)
  return parts.join(" · ")
}

function skippedCount(s: ImportSummary) {
  return s.duplicateCount + s.invalidCount + s.untickedCount
}

/** The dismissible card shown on the list page right after an import. */
export function ImportResultCard({
  summary,
  listId,
  username,
}: {
  summary: ImportSummary
  listId: string
  username: string
}) {
  return (
    <Card role="status" className="py-4">
      <CardContent className="flex items-start gap-3 px-4 sm:items-center">
        <RiCheckboxCircleLine
          aria-hidden
          className="mt-0.5 size-5 shrink-0 text-primary sm:mt-0"
        />
        <div className="flex min-w-0 flex-1 flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="font-medium">{importCountsLine(summary)}</p>
            <p className="truncate text-sm text-muted-foreground">{summary.fileName}</p>
          </div>
          <SkippedRowsSheet
            importId={summary.id}
            count={skippedCount(summary)}
            username={username}
          />
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Dismiss"
          render={<Link href={`/lists/${listId}`} replace scroll={false} />}
          nativeButton={false}
        >
          <RiCloseLine aria-hidden />
        </Button>
      </CardContent>
    </Card>
  )
}

/** The list page's "Imports" section: every import into this list. */
export function ImportsSection({
  imports,
  username,
}: {
  imports: ImportSummary[]
  username: string
}) {
  if (imports.length === 0) return null
  return (
    <section aria-labelledby="imports-heading" className="flex flex-col gap-3">
      <h2 id="imports-heading" className="text-lg font-semibold tracking-tight">
        Imports
      </h2>
      <ul className="flex flex-col divide-y rounded-3xl border">
        {imports.map((item) => (
          <li
            key={item.id}
            className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center"
          >
            <RiFileTextLine aria-hidden className="hidden size-5 shrink-0 text-muted-foreground sm:block" />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className="truncate font-medium">{item.fileName}</p>
              <p className="text-sm text-muted-foreground">
                {formatDate(item.createdAt)} · {importCountsLine(item, false)}
              </p>
            </div>
            <SkippedRowsSheet
              importId={item.id}
              count={skippedCount(item)}
              username={username}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}
