"use client"

import { useRouter } from "next/navigation"
import { useEffect, useState, useTransition } from "react"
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
import { Skeleton } from "@/components/ui/skeleton"
import { LEAD_STATUS_LABEL } from "@/lib/status"

import { deleteList, getListDeleteSummary, type DeleteSummary } from "../actions"

type Summary = { id: string; result: DeleteSummary | "error" }

export function DeleteListDialog({
  id,
  name,
  open,
  onOpenChange,
  redirectTo,
}: {
  id: string
  name: string
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Where to go after deleting (the list's own page needs this). */
  redirectTo?: string
}) {
  const router = useRouter()
  const [summary, setSummary] = useState<Summary | null>(null)
  const [pending, startTransition] = useTransition()

  // Load what will be deleted each time the dialog opens.
  useEffect(() => {
    if (!open) return
    let cancelled = false
    getListDeleteSummary(id).then((res) => {
      if (!cancelled) setSummary({ id, result: res.ok ? res.data : "error" })
    })
    return () => {
      cancelled = true
    }
  }, [open, id])

  const loaded = summary?.id === id ? summary.result : null

  function handleOpenChange(next: boolean) {
    if (!next) setSummary(null)
    onOpenChange(next)
  }

  function confirm() {
    startTransition(async () => {
      const result = await deleteList(id)
      if (result.ok) {
        handleOpenChange(false)
        toast.success("List deleted")
        if (redirectTo) router.push(redirectTo)
      } else {
        toast.error(result.error)
      }
    })
  }

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {loaded && loaded !== "error" ? (
              <>
                Delete <span className="break-words font-semibold">{name}</span>{" "}
                and its {loaded.leadCount} {loaded.leadCount === 1 ? "lead" : "leads"}?
              </>
            ) : (
              <>
                Delete <span className="break-words font-semibold">{name}</span> and its
                leads?
              </>
            )}
          </AlertDialogTitle>
          <AlertDialogDescription render={<div />} className="flex flex-col gap-2">
            {loaded === null && <Skeleton className="h-5 w-48" />}
            {loaded === "error" && (
              <span>Couldn&apos;t load the list details. You can still delete it.</span>
            )}
            {loaded && loaded !== "error" && loaded.active.length > 0 && (
              <span className="font-medium text-destructive">
                {loaded.active
                  .map((a) => `${a.count} ${LEAD_STATUS_LABEL[a.status]}`)
                  .join(" · ")}
              </span>
            )}
            <span>Calls and sales stay in your stats. This can&apos;t be undone.</span>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={confirm}
            disabled={pending || loaded === null}
          >
            {pending ? "Deleting…" : "Delete"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
