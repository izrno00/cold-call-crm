"use client"

import { RiNotification3Line } from "@remixicon/react"

import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Spinner } from "@/components/ui/spinner"

import type { NotificationFeed, NotificationItem as Item } from "../select"
import { NotificationItem } from "./notification-item"

/** What is under the bell's heading: the rows, or why there are none. */
export function NotificationList({
  feed,
  failed,
  now,
  timezone,
  loadingMore,
  onRead,
  onShowMore,
  onRetry,
  onClose,
}: {
  /** Null until they could be loaded. */
  feed: NotificationFeed | null
  failed: boolean
  now: Date
  timezone: string
  loadingMore: boolean
  onRead: (item: Item) => void
  onShowMore: () => void
  onRetry: () => void
  onClose: () => void
}) {
  if (!feed) {
    return failed ? (
      <div className="flex flex-col items-center gap-3 p-6 text-center">
        <p className="text-muted-foreground">Couldn&apos;t load your notifications.</p>
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </div>
    ) : (
      <div className="flex justify-center p-6">
        <Spinner />
      </div>
    )
  }

  if (feed.items.length === 0) {
    return (
      <Empty className="border-0 p-4 pb-6">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <RiNotification3Line aria-hidden />
          </EmptyMedia>
          <EmptyTitle>No notifications</EmptyTitle>
          <EmptyDescription>
            You&apos;ll see demo, sale and transfer updates here.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2">
      <ul className="flex flex-col">
        {feed.items.map((item) => (
          <NotificationItem
            key={item.id}
            item={item}
            now={now}
            timezone={timezone}
            onRead={() => onRead(item)}
            onClose={onClose}
          />
        ))}
      </ul>
      {feed.hasMore && (
        <div className="px-4 pt-2 pb-1">
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            disabled={loadingMore}
            onClick={onShowMore}
          >
            {loadingMore && <Spinner data-icon="inline-start" />}
            Show more
          </Button>
        </div>
      )}
    </div>
  )
}
