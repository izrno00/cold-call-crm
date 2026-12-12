"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { ACTIVE_DELETE_STATUSES } from "@/features/lists/schemas"
import { LEAD_STATUS_LABEL, type LeadStatus } from "@/lib/status"

import { deleteLeads } from "../actions"

export type LeadToDelete = { id: string; status: LeadStatus }

const number = new Intl.NumberFormat("en-GB")

/** "2 Demo awaiting · 1 Sold", only for the statuses worth a warning. */
function activeSummary(leads: readonly LeadToDelete[]): string {
  const counts = new Map<LeadStatus, number>()
  for (const { status } of leads) counts.set(status, (counts.get(status) ?? 0) + 1)
  return ACTIVE_DELETE_STATUSES.filter((status) => counts.has(status))
    .map((status) => `${counts.get(status)} ${LEAD_STATUS_LABEL[status]}`)
    .join(" · ")
}

/**
 * Confirms deleting leads (a row's ⋯ menu, or the selection bar). The counts
 * come from the selection, which keeps each lead's status.
 */
export function DeleteLeadsDialog({
  leads,
  onOpenChange,
  onDeleted,
}: {
  /** The leads to delete; the dialog is open while there are some. */
  leads: readonly LeadToDelete[] | null
  onOpenChange: (open: boolean) => void
  /** The ids that were really deleted. */
  onDeleted: (ids: string[]) => void
}) {
  const [pending, startTransition] = useTransition()
  // The text stays while the dialog fades out, after `leads` went back to null.
  const [shown, setShown] = useState(leads)
  if (leads && leads !== shown) setShown(leads)
  const count = shown?.length ?? 0
  const active = shown ? activeSummary(shown) : ""

  function confirm() {
    if (!leads) return
    startTransition(async () => {
      try {
        const result = await deleteLeads(leads.map((lead) => lead.id))
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        const { deleted, requested } = result.data
        onOpenChange(false)
        if (deleted.length > 0) onDeleted(deleted)
        if (deleted.length === requested) {
          toast.success(deleted.length === 1 ? "Lead deleted" : `${number.format(deleted.length)} leads deleted`)
        } else if (deleted.length === 0) {
          toast.error("No leads were deleted. They may be gone already, or in a pending transfer.")
        } else {
          toast.warning(
            `Deleted ${number.format(deleted.length)} of ${number.format(requested)} leads. The rest are gone already, or in a pending transfer.`,
          )
        }
      } catch {
        toast.error("Couldn't delete the leads. Try again.")
      }
    })
  }

  return (
    <AlertDialog open={leads !== null} onOpenChange={(open) => !pending && onOpenChange(open)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Delete {number.format(count)} {count === 1 ? "lead" : "leads"}?
          </AlertDialogTitle>
          <AlertDialogDescription render={<div />} className="flex flex-col gap-2">
            {active && (
              <span className="font-medium text-destructive">
                Includes {active}.
              </span>
            )}
            <span>Calls and sales stay in your stats. This can&apos;t be undone.</span>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={confirm} disabled={pending}>
            {pending ? "Deleting…" : "Delete"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
