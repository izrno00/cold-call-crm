import { RiUploadLine } from "@remixicon/react"
import Link from "next/link"

import { Button } from "@/components/ui/button"

/** Link to the import page; with `listId`, that list is preselected. */
export function ImportButton({
  listId,
  variant = "default",
  label,
}: {
  listId?: string
  variant?: "default" | "outline"
  label?: string
}) {
  const href = listId ? `/lists/import?list=${listId}` : "/lists/import"
  return (
    <Button variant={variant} render={<Link href={href} />} nativeButton={false}>
      <RiUploadLine aria-hidden data-icon="inline-start" />
      {label ?? (listId ? "Import into this list" : "Import list")}
    </Button>
  )
}
