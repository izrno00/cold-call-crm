"use client"

import { RiEyeLine } from "@remixicon/react"
import { useState, useTransition } from "react"

import { NoData } from "@/components/no-data"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { useIsMobile } from "@/hooks/use-mobile"
import { skipReasonLabel } from "@/lib/csv/import-plan"

import { loadSkippedRows, type SkippedRowsResult } from "../actions"

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; data: SkippedRowsResult }
  | { status: "error"; error: string }

/**
 * "View skipped rows" button + sheet (from the right on desktop, from the
 * bottom on mobile). The rows load when it opens.
 */
export function SkippedRowsSheet({
  importId,
  count,
  username,
  size = "sm",
}: {
  importId: string
  count: number
  username: string
  size?: "sm" | "default"
}) {
  const isMobile = useIsMobile()
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<State>({ status: "idle" })
  const [, startTransition] = useTransition()

  function onOpenChange(next: boolean) {
    setOpen(next)
    if (next && state.status !== "done") {
      setState({ status: "loading" })
      startTransition(async () => {
        const result = await loadSkippedRows(importId)
        setState(
          result.ok
            ? { status: "done", data: result.data }
            : { status: "error", error: result.error }
        )
      })
    }
  }

  return (
    <>
      <Button
        variant="outline"
        size={size}
        onClick={() => onOpenChange(true)}
        disabled={count === 0}
      >
        <RiEyeLine aria-hidden data-icon="inline-start" />
        View skipped rows
      </Button>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side={isMobile ? "bottom" : "right"}
          className="data-[side=bottom]:max-h-[85svh] sm:max-w-md"
        >
          <SheetHeader>
            <SheetTitle>Skipped rows ({count})</SheetTitle>
            <SheetDescription>
              {state.status === "done" ? state.data.fileName : "Rows that weren’t imported."}
            </SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
            {state.status === "error" ? (
              <p role="alert" className="text-sm text-destructive">
                {state.error}
              </p>
            ) : state.status !== "done" ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : (
              <ul className="flex flex-col divide-y">
                {state.data.rows.map((row) => (
                  <li key={row.row} className="flex flex-col gap-0.5 py-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="min-w-0 font-medium break-words">
                        {row.data.name || <NoData />}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        Row {row.row}
                      </span>
                    </div>
                    <span className="text-sm">{row.data.phone || <NoData />}</span>
                    <span className="text-sm text-muted-foreground">
                      {skipReasonLabel(row, username)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
