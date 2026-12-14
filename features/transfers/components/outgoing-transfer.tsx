import { relativeTime } from "@/lib/relative-time"
import { leadsText } from "@/lib/transfers/summary"

import type { PendingTransfer } from "../queries"
import { CancelTransferButton } from "./cancel-transfer-button"

/** "Waiting for ana to accept Frizeri Osijek", with Cancel. */
export function OutgoingTransfer({
  transfer: { id, username, listName, wholeList, leadCount, note, createdAt },
  now,
}: {
  transfer: PendingTransfer
  now: Date
}) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-3xl border py-2 pr-2 pl-4 text-sm text-muted-foreground">
      <div className="flex min-w-0 flex-col gap-0.5 py-1.5">
        <p className="break-words">
          Waiting for {username} to accept{" "}
          <span className="font-medium text-foreground">
            {wholeList ? listName : leadsText(leadCount)}
          </span>
          {wholeList && ` · ${leadsText(leadCount)}`}
          {` · ${relativeTime(new Date(createdAt), now)}`}
        </p>
        {note && <p className="line-clamp-2 break-words">{note}</p>}
      </div>
      <CancelTransferButton
        transferId={id}
        leadCount={leadCount}
        label={`Cancel sending ${wholeList ? listName : leadsText(leadCount)} to ${username}`}
      />
    </div>
  )
}
