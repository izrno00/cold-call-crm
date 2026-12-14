"use client"

import { RiUserForbidLine, RiUserFollowLine } from "@remixicon/react"
import { useRouter } from "next/navigation"
import { useTransition } from "react"
import { toast } from "sonner"

import { ResponsiveDialog } from "@/components/responsive-dialog"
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
import { Button } from "@/components/ui/button"
import { useTransientState } from "@/hooks/use-transient-open"
import type { DeactivationPreview } from "@/lib/admin/users"

import { blockLogin, reactivateUser } from "../actions"
import type { UserStats } from "../queries"
import { DeactivateForm } from "./deactivate-form"

type Dialog = "deactivate" | "block-login" | "reactivate"

/**
 * Deactivate or Reactivate on a user's page, with their pop-ups (PRD §5). They
 * are together because the page reloads as inactive as soon as the user is
 * deactivated, and "block-login" may still have to open then.
 */
export function AccountActions({
  user,
  preview,
}: {
  user: Pick<UserStats, "user_id" | "username" | "is_active">
  preview: DeactivationPreview
}) {
  const router = useRouter()
  const [dialog, setDialog] = useTransientState<Dialog | null>(null)
  const [, startRefresh] = useTransition()
  const { user_id: userId, username } = user
  const close = () => setDialog(null)

  return (
    <>
      {user.is_active ? (
        <Button
          variant="outline"
          onClick={() => {
            setDialog("deactivate")
            // The user may have worked since the page loaded.
            startRefresh(() => router.refresh())
          }}
        >
          <RiUserForbidLine aria-hidden data-icon="inline-start" />
          Deactivate
        </Button>
      ) : (
        <Button variant="outline" onClick={() => setDialog("reactivate")}>
          <RiUserFollowLine aria-hidden data-icon="inline-start" />
          Reactivate
        </Button>
      )}

      <ResponsiveDialog
        open={dialog === "deactivate"}
        onOpenChange={(open) => !open && close()}
        title={`Deactivate ${username}?`}
        description="They are signed out and can't sign in any more. Their calls, sales and payments stay in your numbers."
        className="sm:max-w-lg"
      >
        {dialog === "deactivate" && (
          <DeactivateForm
            userId={userId}
            username={username}
            preview={preview}
            onClose={close}
            onLoginNotBlocked={() => setDialog("block-login")}
          />
        )}
      </ResponsiveDialog>

      <ConfirmDialog
        open={dialog === "block-login"}
        onClose={close}
        title="The login isn't blocked yet"
        description={`${username} is deactivated and can't use CallScan, but blocking the login itself failed. Try again to finish it.`}
        cancelLabel="Leave it"
        confirmLabel="Try again"
        pendingLabel="Blocking…"
        success={`${username}'s login is blocked`}
        action={() => blockLogin(userId)}
      />
      <ConfirmDialog
        open={dialog === "reactivate"}
        onClose={close}
        title={`Reactivate ${username}?`}
        description="They can sign in again with their old password. Their old leads don't come back."
        cancelLabel="Cancel"
        confirmLabel="Reactivate"
        pendingLabel="Reactivating…"
        success={`${username} is active again`}
        action={() => reactivateUser(userId)}
      />
    </>
  )
}

/** A question with one action. It stays open when the action fails. */
function ConfirmDialog({
  open,
  onClose,
  title,
  description,
  cancelLabel,
  confirmLabel,
  pendingLabel,
  success,
  action,
}: {
  open: boolean
  onClose: () => void
  title: string
  description: string
  cancelLabel: string
  confirmLabel: string
  pendingLabel: string
  /** The toast when it worked. */
  success: string
  action: () => ReturnType<typeof blockLogin>
}) {
  const [pending, startTransition] = useTransition()

  function confirm() {
    startTransition(async () => {
      try {
        const result = await action()
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        onClose()
        toast.success(success)
      } catch {
        toast.error("That didn't work. Try again.")
      }
    })
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && !pending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction onClick={confirm} disabled={pending}>
            {pending ? pendingLabel : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
