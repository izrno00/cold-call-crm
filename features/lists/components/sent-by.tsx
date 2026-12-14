import { cn } from "@/lib/utils"

import type { ListSummary } from "../queries"

/** "Sent by ana" and the sender's note, for a list that came from another user. */
export function SentBy({
  list: { sentByUsername, note },
  className,
  noteClassName,
}: {
  list: Pick<ListSummary, "sentByUsername" | "note">
  className?: string
  noteClassName?: string
}) {
  if (!sentByUsername) return null
  return (
    <div className={cn("flex min-w-0 flex-col gap-0.5 text-sm text-muted-foreground", className)}>
      <span>Sent by {sentByUsername}</span>
      {note && <span className={cn("break-words whitespace-pre-line", noteClassName)}>{note}</span>}
    </div>
  )
}
