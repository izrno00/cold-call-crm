"use client"

import {
  RiDeleteBinLine,
  RiDownload2Line,
  RiEditLine,
  RiMoreLine,
  RiSendPlane2Line,
  RiUploadLine,
} from "@remixicon/react"
import Link from "next/link"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

import { SendLeadsDialog, type LeadsToSend } from "@/features/transfers/components/send-leads-dialog"
import { useTransientState } from "@/hooks/use-transient-open"
import { sendingText } from "@/lib/transfers/summary"

import type { ListSummary } from "../queries"
import { exportHref } from "../schemas"
import { DeleteListDialog } from "./delete-list-dialog"
import { RenameListDialog } from "./rename-list-dialog"

/** The "⋯" menu for one list. While the whole list is being sent, only Export and Rename work. */
export function ListActionsMenu({
  list: { id, name, leadCount, sending },
  redirectAfterDelete,
}: {
  list: Pick<ListSummary, "id" | "name" | "leadCount" | "sending">
  redirectAfterDelete?: string
}) {
  const [renameOpen, setRenameOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [toSend, setToSend] = useTransientState<LeadsToSend | null>(null)

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" size="icon" aria-label={`Actions for ${name}`} />
          }
        >
          <RiMoreLine aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            disabled={sending !== null}
            // Without the link while disabled, so it can't be followed.
            render={sending ? undefined : <Link href={`/lists/import?list=${id}`} />}
          >
            <RiUploadLine aria-hidden />
            Import into this list
          </DropdownMenuItem>
          {/* A plain link: the route handler answers with a file download. */}
          <DropdownMenuItem render={<a href={exportHref([id])} />}>
            <RiDownload2Line aria-hidden />
            Export CSV
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setRenameOpen(true)}>
            <RiEditLine aria-hidden />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={sending !== null || leadCount === 0}
            onClick={() => setToSend({ listId: id, name })}
          >
            <RiSendPlane2Line aria-hidden />
            Send…
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            disabled={sending !== null}
            onClick={() => setDeleteOpen(true)}
          >
            <RiDeleteBinLine aria-hidden />
            Delete
          </DropdownMenuItem>
          {sending && (
            <div className="px-3 py-2 text-xs text-muted-foreground">{sendingText(sending.to)}</div>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <RenameListDialog
        id={id}
        name={name}
        open={renameOpen}
        onOpenChange={setRenameOpen}
      />
      <DeleteListDialog
        id={id}
        name={name}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        redirectTo={redirectAfterDelete}
      />
      <SendLeadsDialog leads={toSend} onOpenChange={(open) => !open && setToSend(null)} />
    </>
  )
}
