import { RiUploadLine } from "@remixicon/react"
import Link from "next/link"

import { Button } from "@/components/ui/button"

/** Link to the import page; with `listId`, that list is preselected. */
export function ImportButton({
  listId,
  variant = "default",
  label,
  disabled = false,
}: {
  listId?: string
  variant?: "default" | "outline"
  label?: string
  disabled?: boolean
}) {
  const href = listId ? `/lists/import?list=${listId}` : "/lists/import"
  const content = (
    <>
      <RiUploadLine aria-hidden data-icon="inline-start" />
      {label ?? (listId ? "Import into this list" : "Import list")}
    </>
  )
  // Disabled, it is a plain button, so there is no link to follow.
  if (disabled) {
    return (
      <Button variant={variant} disabled>
        {content}
      </Button>
    )
  }
  return (
    <Button variant={variant} render={<Link href={href} />} nativeButton={false}>
      {content}
    </Button>
  )
}
