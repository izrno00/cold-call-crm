"use client"

import { toast } from "sonner"

import { renameList } from "../actions"
import { ListNameDialog } from "./list-name-dialog"

export function RenameListDialog({
  id,
  name,
  open,
  onOpenChange,
}: {
  id: string
  name: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <ListNameDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Rename list"
      description="Only the name changes. The leads stay where they are."
      submitLabel="Save"
      pendingLabel="Saving…"
      defaultName={name}
      submit={(input) => renameList(id, input)}
      onDone={() => {
        onOpenChange(false)
        toast.success("List renamed")
      }}
    />
  )
}
