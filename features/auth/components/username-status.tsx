import { RiCheckLine, RiCloseLine } from "@remixicon/react"

import { FieldDescription } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { USERNAME_HINT } from "@/lib/username"

import type { UsernameStatus } from "../use-username-check"

/** Hint / "Checking…" / "Available" / "Taken" line under a username input. */
export function UsernameStatusText({ status }: { status: UsernameStatus }) {
  if (status === "checking")
    return (
      <FieldDescription className="flex items-center gap-1.5" aria-live="polite">
        <Spinner className="size-3.5" aria-hidden /> Checking…
      </FieldDescription>
    )
  if (status === "available")
    return (
      <FieldDescription
        className="flex items-center gap-1.5 text-foreground"
        aria-live="polite"
      >
        <RiCheckLine className="size-4" aria-hidden /> Available
      </FieldDescription>
    )
  if (status === "taken")
    return (
      <FieldDescription
        className="flex items-center gap-1.5 text-destructive"
        aria-live="polite"
      >
        <RiCloseLine className="size-4" aria-hidden /> Taken
      </FieldDescription>
    )
  return <FieldDescription>{USERNAME_HINT}</FieldDescription>
}
