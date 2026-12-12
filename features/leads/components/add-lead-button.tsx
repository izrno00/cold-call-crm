"use client"

import { RiAddLine } from "@remixicon/react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { useTransientOpen } from "@/hooks/use-transient-open"
import { DEFAULT_LEAD_VIEW, leadViewSearch } from "@/lib/leads/view"
import { cleanQuery } from "@/lib/search"

import { LeadFormDialog } from "./lead-form-dialog"

/**
 * "Add lead" for a list's header and its empty state. The success toast has
 * a View button that searches the list for the new lead's phone.
 */
export function AddLeadButton({
  listId,
  basePath,
  variant = "outline",
}: {
  listId: string
  basePath: string
  variant?: "default" | "outline"
}) {
  const router = useRouter()
  const [open, setOpen] = useTransientOpen()

  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>
        <RiAddLine aria-hidden data-icon="inline-start" />
        Add lead
      </Button>
      <LeadFormDialog
        mode={{ type: "add", listId }}
        open={open}
        onOpenChange={setOpen}
        onSaved={(saved) => {
          if (saved.type !== "add") return
          const q = cleanQuery(saved.phone)
          toast.success("Lead added", {
            action: q
              ? {
                  label: "View",
                  onClick: () =>
                    router.push(basePath + leadViewSearch({ ...DEFAULT_LEAD_VIEW, q })),
                }
              : undefined,
          })
        }}
      />
    </>
  )
}
