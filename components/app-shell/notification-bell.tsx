"use client"

import { RiNotification3Line } from "@remixicon/react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import { NotificationList } from "@/features/notifications/components/notification-list"
import type { NotificationFeed } from "@/features/notifications/select"
import { useNotifications } from "@/features/notifications/use-notifications"
import { useNow } from "@/hooks/use-now"
import { useTransientOpen } from "@/hooks/use-transient-open"

const MAX_BADGE = 9

/** The bell in the header: the unread count, and the latest notifications (PRD §11.1). */
export function NotificationBell({
  userId,
  timezone,
  serverNow,
  initial,
}: {
  userId: string
  /** The user's timezone, for the follow-up day of a demo. */
  timezone: string
  /** The time of the request (`lib/server-now.ts`). */
  serverNow: number
  /** Null when they couldn't be loaded. */
  initial: NotificationFeed | null
}) {
  const now = useNow(serverNow)
  const [open, setOpen] = useTransientOpen()
  const { feed, failed, loadingMore, read, readAll, showMore, reload } = useNotifications({
    userId,
    timezone,
    initial,
  })
  const unread = feed?.unread ?? 0

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        // A lead that was sent on or a list that was deleted can't be opened any
        // more, and neither of those changes the notification itself.
        if (next) void reload()
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="relative"
            aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
          />
        }
      >
        <RiNotification3Line aria-hidden />
        {unread > 0 && (
          <Badge
            aria-hidden
            className="pointer-events-none absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 text-[0.625rem] tabular-nums"
          >
            {unread > MAX_BADGE ? `${MAX_BADGE}+` : unread}
          </Badge>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="max-h-[min(36rem,var(--available-height))] w-96 max-w-(--available-width) gap-0 overflow-hidden p-0"
      >
        <div className="flex min-h-12 shrink-0 items-center justify-between gap-2 px-4 pt-2">
          <PopoverTitle>Notifications</PopoverTitle>
          {unread > 0 && (
            <Button variant="ghost" size="sm" className="-mr-2" onClick={readAll}>
              Mark all read
            </Button>
          )}
        </div>
        <NotificationList
          feed={feed}
          failed={failed}
          now={now}
          timezone={timezone}
          loadingMore={loadingMore}
          onRead={read}
          onShowMore={showMore}
          onRetry={reload}
          onClose={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  )
}
