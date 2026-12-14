"use client"

import { useTransition } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { cancelledText } from "@/lib/transfers/summary"

import { cancelTransfer } from "../actions"

/** The sender takes a pending transfer back. It asks nothing: the leads can be sent again. */
export function CancelTransferButton({
  transferId,
  leadCount,
  label,
}: {
  transferId: string
  leadCount: number
  /** Says what is cancelled, for screen readers. It must start with "Cancel". */
  label: string
}) {
  const [cancelling, startCancelling] = useTransition()

  function cancel() {
    startCancelling(async () => {
      try {
        const result = await cancelTransfer(transferId)
        if (result.ok) toast.success(cancelledText(leadCount))
        else toast.error(result.error)
      } catch {
        toast.error("Couldn't cancel the transfer. Try again.")
      }
    })
  }

  return (
    <Button variant="ghost" size="sm" onClick={cancel} disabled={cancelling} aria-label={label}>
      {cancelling && <Spinner data-icon="inline-start" />}
      Cancel
    </Button>
  )
}
