"use client"

import { useState } from "react"
import { toast } from "sonner"

import { markSold } from "@/features/sales/actions"
import type { SaleFormFailure } from "@/features/sales/components/sale-form"
import type { SaleFormValues } from "@/features/sales/schemas"
import { useTransientState } from "@/hooks/use-transient-open"
import { quickPickPatch, type StatusPick } from "@/lib/leads/status-pick"
import {
  isPopupStatus,
  LEAD_STATUS_LABEL,
  type LeadStatus,
  type PopupStatus,
} from "@/lib/status"

import { setLeadStatus, undoStatusChange } from "../actions"
import type { LeadFields, LeadRow } from "../queries"
import type { LeadStatusPatch } from "../schemas"

/** How long the Undo toast stays (PRD §4.2). The database allows 15 seconds. */
export const UNDO_TOAST_MS = 10_000

const SAVE_ERROR = "Couldn't save the status. Try again."

const undoToastId = (leadId: string) => `status-undo-${leadId}`

/**
 * The pop-up for a status, and whether it is open (its content stays while it
 * closes). Sold has its own form, which makes a sale.
 */
export type StatusPopup<T = LeadFields> = { lead: T; status: PopupStatus; open: boolean }
export type SoldPopup<T = LeadFields> = { lead: T; status: "sold"; open: boolean }

/** The fields a quick pick changes before the server answers; put back if it fails. */
const QUICK_FIELDS = [
  "status",
  "callback_at",
  "follow_up_at",
  "call_count",
  "last_call_at",
  "last_call_status",
] as const

/**
 * Picking a status (PRD §4.1, §4.2). New and No answer save at once: the row
 * changes first and goes back with an error toast if saving fails. The other
 * statuses open a pop-up that stays open until the server has answered, so an
 * error doesn't lose what was typed. Either way a toast offers Undo for 10
 * seconds, one per lead, and a lead can't be picked again while it saves. Sold
 * has no Undo: Cancel sale on the Sales page does that (PRD §9.5).
 */
export function useStatusPicker<T extends LeadFields = LeadRow>({
  getRow,
  patchLead,
  isHidden,
  refreshPage,
  onSaved,
  onRefused,
}: {
  getRow: (id: string) => T | undefined
  patchLead: (id: string, patch: Partial<LeadFields>) => void
  /** The user went to another page; this one is kept, but not on screen. */
  isHidden: () => boolean
  /** Reloads the rows on screen, when the changed one isn't among this page's. */
  refreshPage: () => void
  /** After a pick was saved, or undone: something else on the page depends on it. */
  onSaved?: (leadId: string, change: "pick" | "undo") => void
  /** The server refused what a pop-up sent: the lead may have changed meanwhile. */
  onRefused?: () => void
}) {
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set())
  // The pop-up closes when the page is hidden (guides/preserving-ui-state.md).
  const [popup, setPopup] = useTransientState<StatusPopup<T> | SoldPopup<T> | null>(null)

  function setBusy(id: string, busy: boolean) {
    setSaving((current) => {
      const next = new Set(current)
      if (busy) next.add(id)
      else next.delete(id)
      return next
    })
  }

  async function undo(leadId: string, changeId: number) {
    try {
      const result = await undoStatusChange(changeId)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      if (getRow(leadId)) patchLead(leadId, result.data.lead)
      // The page on screen may show this lead too.
      if (!getRow(leadId) || isHidden()) refreshPage()
      onSaved?.(leadId, "undo")
      toast.success("Undone")
    } catch {
      toast.error("Couldn't undo. Try again.")
    }
  }

  function showUndo(lead: T, status: LeadStatus, changeId: number) {
    // One toast per lead: a newer pick replaces the older one.
    toast(LEAD_STATUS_LABEL[status], {
      id: undoToastId(lead.id),
      description: lead.company,
      duration: UNDO_TOAST_MS,
      action: { label: "Undo", onClick: () => void undo(lead.id, changeId) },
    })
  }

  function applyResult(lead: T, status: LeadStatus, changeId: number, fields: LeadStatusPatch) {
    patchLead(lead.id, fields)
    if (isHidden()) refreshPage()
    onSaved?.(lead.id, "pick")
    showUndo(lead, status, changeId)
  }

  async function saveQuickPick(lead: T, status: "new" | "no_answer") {
    setBusy(lead.id, true)
    patchLead(lead.id, quickPickPatch(lead, status, new Date()))
    const putBack = () =>
      patchLead(lead.id, Object.fromEntries(QUICK_FIELDS.map((field) => [field, lead[field]])))
    try {
      const result = await setLeadStatus(lead.id, { status })
      if (result.ok) {
        applyResult(lead, status, result.data.changeId, result.data.lead)
      } else {
        putBack()
        toast.error(result.error)
      }
    } catch {
      putBack()
      toast.error(SAVE_ERROR)
    } finally {
      setBusy(lead.id, false)
    }
  }

  /** The status menu: a pop-up for the statuses that need details, else save now. */
  function pick(lead: T, status: LeadStatus) {
    if (saving.has(lead.id)) return
    if (status === "sold") {
      setPopup({ lead, status, open: true })
    } else if (isPopupStatus(status)) {
      setPopup({ lead, status, open: true })
    } else if (status === "new" || status === "no_answer") {
      void saveQuickPick(lead, status)
    }
  }

  /** A pop-up's Save: resolves to an error message, or null once saved. */
  async function submitPopup(lead: T, statusPick: StatusPick): Promise<string | null> {
    setBusy(lead.id, true)
    try {
      const result = await setLeadStatus(lead.id, statusPick)
      if (!result.ok) {
        onRefused?.()
        return result.error
      }
      applyResult(lead, statusPick.status, result.data.changeId, result.data.lead)
      setPopup((current) => current && { ...current, open: false })
      return null
    } catch {
      return SAVE_ERROR
    } finally {
      setBusy(lead.id, false)
    }
  }

  /** The Sold form's save: resolves to what went wrong, or null once the sale is made. */
  async function submitSold(lead: T, values: SaleFormValues): Promise<SaleFormFailure | null> {
    setBusy(lead.id, true)
    try {
      const result = await markSold(lead.id, values)
      if (!result.ok) {
        onRefused?.()
        return result
      }
      patchLead(lead.id, result.data.lead)
      if (isHidden()) refreshPage()
      onSaved?.(lead.id, "pick")
      closePopup()
      // The earlier pick can't be undone any more.
      toast.dismiss(undoToastId(lead.id))
      toast.success("Marked as Sold", { description: lead.company })
      return null
    } catch {
      return { ok: false, error: SAVE_ERROR }
    } finally {
      setBusy(lead.id, false)
    }
  }

  function closePopup() {
    setPopup((current) => current && { ...current, open: false })
  }

  return { saving, popup, pick, submitPopup, submitSold, closePopup }
}

export type StatusPicker<T extends LeadFields = LeadRow> = ReturnType<typeof useStatusPicker<T>>
