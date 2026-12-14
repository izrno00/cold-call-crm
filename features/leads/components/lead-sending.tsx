import { RiSendPlane2Line } from "@remixicon/react"

import { sendingText } from "@/lib/transfers/summary"
import { cn } from "@/lib/utils"

import type { LeadFields } from "../queries"

/** "Sending to ana", for anything that waits in a pending transfer. */
export function SendingTo({
  username,
  className,
}: {
  username: string | null
  className?: string
}) {
  return (
    <div className={cn("flex items-center gap-1 text-xs text-muted-foreground", className)}>
      <RiSendPlane2Line aria-hidden className="size-3 shrink-0" />
      <span className="min-w-0 break-words">{sendingText(username)}</span>
    </div>
  )
}

/** The line under the status badge of a lead that is being sent. Nobody can change it meanwhile. */
export function LeadSending({
  lead,
}: {
  lead: Pick<LeadFields, "pending_transfer_id" | "sending_to">
}) {
  if (lead.pending_transfer_id === null) return null
  return <SendingTo username={lead.sending_to} />
}
