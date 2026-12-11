"use client"

import {
  RiDeleteBinLine,
  RiDownload2Line,
  RiEditLine,
  RiMoreLine,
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

import { exportHref } from "../schemas"
import { DeleteListDialog } from "./delete-list-dialog"
import { RenameListDialog } from "./rename-list-dialog"

/** The "⋯" menu for one list. */
export function ListActionsMenu({
  id,
  name,
  redirectAfterDelete,
}: {
  id: string
  name: string
  redirectAfterDelete?: string
}) {
  const [renameOpen, setRenameOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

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
          <DropdownMenuItem render={<Link href={`/lists/import?list=${id}`} />}>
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
          <DropdownMenuItem variant="destructive" onClick={() => setDeleteOpen(true)}>
            <RiDeleteBinLine aria-hidden />
            Delete
          </DropdownMenuItem>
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
    </>
  )
}
