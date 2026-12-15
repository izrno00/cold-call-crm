import type { RealtimeChannel } from "@supabase/supabase-js"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react"
import { toast } from "sonner"

import type { ActionResult } from "@/lib/action-result"
import { describeNotification } from "@/lib/notifications/describe"
import { notificationTarget } from "@/lib/notifications/target"
import { createClient } from "@/lib/supabase/client"

import { markAllRead, markRead } from "./actions"
import {
  loadNotifications,
  NOTIFICATIONS_STEP,
  type NotificationFeed,
  type NotificationItem,
} from "./select"

/** Events that come together (Undo, a cancelled transfer) lead to one reload. */
const RELOAD_DELAY_MS = 300
const RECONNECT_DELAY_MS = 5_000

/** Every subscription gets its own name, so a new one never meets one that is closing. */
let subscriptions = 0

/** The page a link leads to is the one on screen. */
export function isCurrentPage(href: string) {
  return window.location.pathname + window.location.search === href
}

/** `arrived`: ids that came in live since the last time, for their toasts. */
type LiveFeed = NotificationFeed & { arrived: readonly string[] }

/**
 * The bell's data: what the server loaded, then kept live.
 *
 * A realtime event is only a sign that something changed. Its payload is never
 * shown, the rows are loaded again through RLS instead, because a delete carries
 * nothing but an id (and comes for everybody's rows), and because events that
 * were missed while offline aren't sent again. So every reconnect and every
 * return to the tab reloads too.
 */
export function useNotifications({
  userId,
  timezone,
  initial,
}: {
  userId: string
  timezone: string
  /** Null when the server couldn't load them; then the first reload brings them. */
  initial: NotificationFeed | null
}) {
  const router = useRouter()
  const [feed, setFeed] = useState<LiveFeed | null>(initial && { ...initial, arrived: [] })
  const [failed, setFailed] = useState(initial === null)
  const [loadingMore, setLoadingMore] = useState(false)

  const limit = useRef(NOTIFICATIONS_STEP)
  const arrived = useRef(new Set<string>())
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Reloads are numbered. An answer that is older than the one on screen, or from
  // before a "mark as read" was saved, would bring the past back.
  const started = useRef(0)
  const shown = useRef(0)
  const saving = useRef(0)

  const reload = useCallback(async () => {
    // The reload after saving brings everything.
    if (saving.current > 0) return
    const run = ++started.current
    const ids = [...arrived.current]
    try {
      const next = await loadNotifications(createClient(), userId, limit.current)
      if (saving.current > 0 || run < shown.current) return
      shown.current = run
      for (const id of ids) arrived.current.delete(id)
      setFeed({ ...next, arrived: ids })
      setFailed(false)
    } catch {
      // Keep what is on screen. The next event or return to the tab tries again.
      setFailed(true)
    }
  }, [userId])

  const scheduleReload = useCallback(() => {
    timer.current ??= setTimeout(() => {
      timer.current = null
      void reload()
    }, RELOAD_DELAY_MS)
  }, [reload])

  useEffect(() => {
    const supabase = createClient()
    let channel: RealtimeChannel | null = null
    let retry: ReturnType<typeof setTimeout> | undefined
    let stopped = false

    async function connect() {
      // Without the session the read policy lets no event through.
      await supabase.realtime.setAuth()
      if (stopped) return
      const table = { schema: "public", table: "notifications" }
      const mine = { ...table, filter: `user_id=eq.${userId}` }
      const own = supabase
        .channel(`notifications:${userId}:${++subscriptions}`)
        .on<{ id: string }>("postgres_changes", { event: "INSERT", ...mine }, (payload) => {
          arrived.current.add(payload.new.id)
          scheduleReload()
        })
        .on("postgres_changes", { event: "UPDATE", ...mine }, scheduleReload)
        // Deletes can't be filtered.
        .on("postgres_changes", { event: "DELETE", ...table }, scheduleReload)
      channel = own
      own.subscribe((status) => {
        if (stopped || channel !== own) return
        // Also after a lost connection, which the client restores by itself.
        if (status === "SUBSCRIBED") scheduleReload()
        // The server closes it when the session ran out while the computer slept.
        // That one isn't restored.
        if (status === "CLOSED") {
          channel = null
          retry = setTimeout(() => void connect(), RECONNECT_DELAY_MS)
        }
      })
    }
    void connect()

    const onReturn = () => {
      if (document.visibilityState === "visible") scheduleReload()
    }
    document.addEventListener("visibilitychange", onReturn)
    window.addEventListener("online", onReturn)

    return () => {
      stopped = true
      clearTimeout(retry)
      if (timer.current) clearTimeout(timer.current)
      timer.current = null
      document.removeEventListener("visibilitychange", onReturn)
      window.removeEventListener("online", onReturn)
      if (channel) void supabase.removeChannel(channel)
    }
  }, [userId, scheduleReload])

  /** Shows a change at once, saves it, then loads what is really there. */
  async function save(change: (feed: LiveFeed) => LiveFeed, action: () => Promise<ActionResult>) {
    setFeed((current) => current && change(current))
    saving.current++
    let error: string | undefined
    try {
      const result = await action()
      if (!result.ok) error = result.error
    } catch {
      error = "Couldn't mark it as read. Try again."
    }
    saving.current--
    shown.current = started.current + 1
    if (error) toast.error(error)
    void reload()
  }

  function read(item: NotificationItem) {
    if (item.read_at) return
    const now = new Date().toISOString()
    void save(
      (current) => ({
        ...current,
        unread: Math.max(current.unread - 1, 0),
        items: current.items.map((row) => (row.id === item.id ? { ...row, read_at: now } : row)),
      }),
      () => markRead(item.id),
    )
  }

  function readAll() {
    const now = new Date().toISOString()
    void save(
      (current) => ({
        ...current,
        unread: 0,
        items: current.items.map((row) => ({ ...row, read_at: row.read_at ?? now })),
      }),
      markAllRead,
    )
  }

  async function showMore() {
    limit.current += NOTIFICATIONS_STEP
    setLoadingMore(true)
    await reload()
    setLoadingMore(false)
  }

  const toasted = useRef(new Set<string>())
  const announce = useEffectEvent(({ items, arrived: ids }: LiveFeed) => {
    const unread = new Map(items.filter((item) => !item.read_at).map((item) => [item.id, item]))
    for (const id of ids) {
      const item = unread.get(id)
      // Taken back or read before it could be shown.
      if (!item || toasted.current.has(id)) continue
      toasted.current.add(id)
      const { title, detail } = describeNotification(item, timezone)
      const href = notificationTarget(item)
      toast(title, {
        id,
        description: detail,
        action: href && {
          label: "Open",
          onClick: () => {
            read(item)
            if (isCurrentPage(href)) router.refresh()
            else router.push(href)
          },
        },
      })
    }
    // Undone, or read in the bell or in another tab.
    for (const id of toasted.current) {
      if (unread.has(id)) continue
      toast.dismiss(id)
      toasted.current.delete(id)
    }
  })
  useEffect(() => {
    if (feed) announce(feed)
  }, [feed])

  return { feed, failed, loadingMore, read, readAll, showMore, reload }
}
