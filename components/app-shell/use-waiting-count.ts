import { usePathname } from "next/navigation"
import { useEffect, useEffectEvent, useRef, useState } from "react"

import { WAITING_STATUSES } from "@/lib/admin/queue"
import { createClient } from "@/lib/supabase/client"

/** What the server counted. A new object every time it renders the sidebar. */
export type WaitingCount = { count: number | null }

const TAB_RECOUNT_MS = 30_000

/**
 * How many leads wait for the admin. The sidebar stays mounted while pages
 * change, so the server's count gets old: it is counted again on every page
 * change, and when the browser tab is shown again, at most once every 30
 * seconds. A refresh brings a new count from the server, which replaces it.
 */
export function useWaitingCount(server: WaitingCount): number | null {
  const pathname = usePathname()
  const [state, setState] = useState({ server, count: server.count })
  if (state.server !== server) setState({ server, count: server.count })
  const countedAt = useRef(0)

  const recount = useEffectEvent(async () => {
    countedAt.current = Date.now()
    const { count, error } = await createClient()
      .from("leads")
      .select("id", { count: "exact", head: true })
      .in("status", WAITING_STATUSES)
    // Keep the old count if this failed, and the server's if that is newer.
    if (error) return
    setState((current) => (current.server === server ? { server, count } : current))
  })

  const shownPath = useRef(pathname)
  useEffect(() => {
    if (shownPath.current === pathname) return
    shownPath.current = pathname
    void recount()
  }, [pathname])

  useEffect(() => {
    const onTabChange = () => {
      if (document.visibilityState !== "visible") return
      if (Date.now() - countedAt.current >= TAB_RECOUNT_MS) void recount()
    }
    document.addEventListener("visibilitychange", onTabChange)
    return () => document.removeEventListener("visibilitychange", onTabChange)
  }, [])

  return state.count
}
