"use client"

import { RiExternalLinkLine } from "@remixicon/react"
import Link from "next/link"
import { useRouter } from "next/navigation"

import { describeNotification } from "@/lib/notifications/describe"
import { demoLink, notificationTarget } from "@/lib/notifications/target"
import { relativeTime } from "@/lib/relative-time"
import { cn } from "@/lib/utils"

import type { NotificationItem as Item } from "../select"
import { isCurrentPage } from "../use-notifications"

/**
 * One row of the bell. It is a link while there is something to open; a lead that
 * was deleted or sent on leaves plain text (PRD §11.1).
 */
export function NotificationItem({
  item,
  now,
  timezone,
  onRead,
  onClose,
}: {
  item: Item
  now: Date
  timezone: string
  onRead: () => void
  /** Closes the bell when the link leads to another page in this tab. */
  onClose: () => void
}) {
  const router = useRouter()
  const { title, detail } = describeNotification(item, timezone)
  const href = notificationTarget(item)
  const demo = demoLink(item)

  const text = (
    <>
      <span
        aria-hidden
        className={cn("mt-1.5 size-2 shrink-0 rounded-full", !item.read_at && "bg-primary")}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn("break-words", item.read_at ? "text-muted-foreground" : "font-medium")}>
          {!item.read_at && <span className="sr-only">Unread: </span>}
          {title}
        </span>
        <span className="text-xs break-words text-muted-foreground">
          {detail && `${detail} · `}
          {relativeTime(new Date(item.created_at), now)}
        </span>
      </span>
    </>
  )

  return (
    <li className="flex flex-col">
      {href ? (
        <Link
          href={href}
          // The bell is on every page, so its links don't load pages in advance.
          prefetch={false}
          className="flex gap-3 px-4 py-2.5 outline-none hover:bg-muted focus-visible:bg-muted"
          onClick={onRead}
          onNavigate={(event) => {
            onClose()
            if (!isCurrentPage(href)) return
            // Already there: load what is new instead.
            event.preventDefault()
            window.scrollTo({ top: 0 })
            router.refresh()
          }}
        >
          {text}
        </Link>
      ) : (
        <div className="flex gap-3 px-4 py-2.5">{text}</div>
      )}
      {demo && (
        <a
          href={demo}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onRead}
          className="mb-2 ml-9 inline-flex w-fit items-center gap-1 text-xs font-medium underline-offset-4 hover:underline"
        >
          Open demo
          <RiExternalLinkLine aria-hidden className="size-3.5" />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      )}
    </li>
  )
}
