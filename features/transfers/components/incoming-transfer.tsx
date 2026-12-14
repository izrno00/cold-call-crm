"use client"

import { useRouter } from "next/navigation"
import { useTransition } from "react"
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
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { useTransientOpen } from "@/hooks/use-transient-open"
import { relativeTime } from "@/lib/relative-time"
import { acceptedText, leadsText, statusCountsText } from "@/lib/transfers/summary"

import { acceptTransfer, declineTransfer } from "../actions"
import type { PendingTransfer } from "../queries"
import type { AcceptFormValues } from "../schemas"
import { AcceptDialog } from "./accept-dialog"

/** A list that accepted leads can go into. */
export type TargetList = { id: string; name: string; leadCount: number }

const ACCEPT_ERROR = "Couldn't accept the leads. Try again."

/**
 * "ana sent you Frizeri Osijek", with Accept and Decline. Company names and
 * phone numbers show only after accepting, so this has just the numbers.
 */
export function IncomingTransfer({
  transfer,
  lists,
  now,
}: {
  transfer: PendingTransfer
  lists: readonly TargetList[]
  now: Date
}) {
  const { id, username, listName, wholeList, leadCount, statusCounts, note, createdAt } = transfer
  const router = useRouter()
  const [accepting, startAccepting] = useTransition()
  const [declining, startDeclining] = useTransition()
  const [choosing, setChoosing] = useTransientOpen()
  const [confirming, setConfirming] = useTransientOpen()
  const busy = accepting || declining
  const what = wholeList ? listName : leadsText(leadCount)
  // A whole list always becomes a new list, and without lists there is no choice.
  const canChoose = !wholeList && lists.length > 0

  /** Resolves to a message for the list field; any other message is a toast. */
  function accept(values: AcceptFormValues) {
    return new Promise<string | null>((resolve) => {
      startAccepting(async () => {
        try {
          const result = await acceptTransfer(id, values)
          if (result.ok) {
            const { listId, leadCount: added } = result.data
            setChoosing(false)
            toast.success(acceptedText(added), {
              action: { label: "Open list", onClick: () => router.push(`/lists/${listId}`) },
            })
            resolve(null)
          } else if (result.field === "listId") {
            resolve(result.error)
          } else {
            // The card and its dialog may be gone by now, so the toast says it.
            toast.error(result.error)
            resolve(null)
          }
        } catch {
          toast.error(ACCEPT_ERROR)
          resolve(null)
        }
      })
    })
  }

  function decline() {
    startDeclining(async () => {
      try {
        const result = await declineTransfer(id)
        setConfirming(false)
        if (result.ok) toast.success(`Declined. The leads stay with ${username}.`)
        else toast.error(result.error)
      } catch {
        toast.error("Couldn't decline the leads. Try again.")
      }
    })
  }

  return (
    <Card size="sm">
      <CardHeader className="gap-1">
        <h2 className="min-w-0 text-base break-words">
          {username} sent you <span className="font-semibold">{what}</span>
        </h2>
        <p className="text-muted-foreground">
          {wholeList && `${leadsText(leadCount)} · `}
          {relativeTime(new Date(createdAt), now)}
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p>{statusCountsText(statusCounts)}</p>
        {note && (
          <blockquote className="border-l-2 pl-3 break-words whitespace-pre-line text-muted-foreground">
            {note}
          </blockquote>
        )}
      </CardContent>
      <CardFooter className="gap-2">
        <Button
          disabled={busy}
          onClick={() =>
            canChoose ? setChoosing(true) : void accept({ mode: "new", listId: "" })
          }
        >
          {accepting && <Spinner data-icon="inline-start" />}
          {canChoose ? "Accept…" : "Accept"}
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => setConfirming(true)}>
          Decline
        </Button>
      </CardFooter>

      {canChoose && (
        <AcceptDialog
          open={choosing}
          onOpenChange={setChoosing}
          transfer={transfer}
          lists={lists}
          accepting={accepting}
          onAccept={accept}
        />
      )}
      <AlertDialog open={confirming} onOpenChange={(open) => !declining && setConfirming(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <span className="break-words">Decline {what}?</span>
            </AlertDialogTitle>
            <AlertDialogDescription>The leads stay with {username}.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={declining}>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={decline} disabled={declining}>
              {declining ? "Declining…" : "Decline"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
