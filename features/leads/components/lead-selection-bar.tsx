"use client"

import {
  RiCloseLine,
  RiDeleteBinLine,
  RiDownload2Line,
  RiSendPlane2Line,
} from "@remixicon/react"
import { useTransition } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { downloadCsv } from "@/lib/download"

import { exportLeads } from "../actions"
import { MAX_SELECTED_LEADS } from "../schemas"

const number = new Intl.NumberFormat("en-GB")

/** "50 selected · Select all 143 matching leads · Export · Send · Delete · Clear". */
export function LeadSelectionBar({
  ids,
  total,
  wholePageSelected,
  selectingAll,
  onSelectAll,
  onSend,
  onDelete,
  onClear,
}: {
  ids: readonly string[]
  /** Leads that match the current view, on every page. */
  total: number
  wholePageSelected: boolean
  selectingAll: boolean
  onSelectAll: () => void
  onSend: () => void
  onDelete: () => void
  onClear: () => void
}) {
  const [exporting, startExport] = useTransition()

  function exportSelected() {
    startExport(async () => {
      try {
        const result = await exportLeads([...ids])
        if (result.ok) downloadCsv(result.data.csv, result.data.fileName)
        else toast.error(result.error)
      } catch {
        toast.error("Couldn't export the leads. Try again.")
      }
    })
  }

  return (
    <div
      role="toolbar"
      aria-label="Selected leads"
      className="sticky bottom-4 z-10 flex flex-wrap items-center gap-1.5 rounded-3xl border bg-background p-2 pl-4 shadow-sm max-md:order-last md:top-18 md:bottom-auto"
    >
      <span className="text-sm font-medium" aria-live="polite">
        {number.format(ids.length)} selected
      </span>
      {wholePageSelected && ids.length < Math.min(total, MAX_SELECTED_LEADS) && (
        <Button size="sm" variant="link" onClick={onSelectAll} disabled={selectingAll}>
          {selectingAll && <Spinner data-icon="inline-start" />}
          {total > MAX_SELECTED_LEADS
            ? `Select the first ${number.format(MAX_SELECTED_LEADS)} matching leads`
            : `Select all ${number.format(total)} matching leads`}
        </Button>
      )}
      <div className="ml-auto flex items-center gap-1.5">
        <Button size="sm" variant="outline" onClick={exportSelected} disabled={exporting}>
          {exporting ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <RiDownload2Line aria-hidden data-icon="inline-start" />
          )}
          Export
        </Button>
        <Button size="sm" variant="outline" onClick={onSend} disabled={exporting}>
          <RiSendPlane2Line aria-hidden data-icon="inline-start" />
          Send
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="text-destructive"
          onClick={onDelete}
          disabled={exporting}
        >
          <RiDeleteBinLine aria-hidden data-icon="inline-start" />
          Delete
        </Button>
        <Button size="sm" variant="ghost" onClick={onClear} className="max-sm:px-2">
          <RiCloseLine aria-hidden data-icon="inline-start" />
          {/* Icon only on phones, so the bar stays short. */}
          <span className="max-sm:sr-only">Clear</span>
        </Button>
      </div>
    </div>
  )
}
