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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"

import { resendInvite, revokeInvite } from "../actions"

/** Resend and Revoke for one pending invite. */
export function InviteActions({ id, email }: { id: string; email: string }) {
  const [resending, startResend] = useTransition()
  const [revoking, startRevoke] = useTransition()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const busy = resending || revoking

  function resend() {
    startResend(async () => {
      const result = await resendInvite(id)
      if (result.ok) toast.success(`New invite link sent to ${email}`)
      else toast.error(result.error)
    })
  }

  function revoke() {
    startRevoke(async () => {
      const result = await revokeInvite(id)
      if (result.ok) {
        setConfirmOpen(false)
        toast.success(`Invite for ${email} revoked`)
      } else {
        toast.error(result.error)
      }
    })
  }

  return (
    <div className="flex items-center gap-1">
      <Button variant="ghost" size="sm" onClick={resend} disabled={busy}>
        {resending ? "Sending…" : "Resend"}
      </Button>
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogTrigger
          render={<Button variant="ghost" size="sm" disabled={busy} />}
        >
          Revoke
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke this invite?</AlertDialogTitle>
            <AlertDialogDescription>
              The link sent to {email} will stop working. You can invite them
              again later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={revoking}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={revoke}
              disabled={revoking}
            >
              {revoking ? "Revoking…" : "Revoke"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
