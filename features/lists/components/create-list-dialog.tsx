"use client"

import { RiAddLine } from "@remixicon/react"
import { useState } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"

import { createList } from "../actions"
import { ListNameDialog } from "./list-name-dialog"

/** "Create list" button + dialog. */
export function CreateListDialog({
  variant = "default",
}: {
  variant?: "default" | "outline"
}) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>
        <RiAddLine aria-hidden data-icon="inline-start" />
        Create list
      </Button>
      <ListNameDialog
        open={open}
        onOpenChange={setOpen}
        title="Create list"
        description="An empty list for leads you add by hand."
        submitLabel="Create"
        pendingLabel="Creating…"
        submit={createList}
        onDone={() => {
          setOpen(false)
          toast.success("List created")
        }}
      />
    </>
  )
}
