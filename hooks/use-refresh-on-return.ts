import { useRouter } from "next/navigation"
import { useEffect, useEffectEvent, useRef } from "react"

import { usePageHidden } from "@/hooks/use-page-hidden"

const TAB_REFRESH_MS = 30_000

/**
 * Reloads the page's data when the user comes back to it: from another page of
 * the app every time, and from another browser tab or window at most once
 * every 30 seconds.
 */
export function useRefreshOnReturn() {
  const router = useRouter()
  const refreshedAt = useRef(0)

  function refresh() {
    refreshedAt.current = Date.now()
    router.refresh()
  }

  usePageHidden(refresh)

  const onTabChange = useEffectEvent(() => {
    if (document.visibilityState !== "visible") return
    if (Date.now() - refreshedAt.current >= TAB_REFRESH_MS) refresh()
  })

  // Next removes the listener while the page is hidden (preserving-ui-state.md).
  useEffect(() => {
    const listener = () => onTabChange()
    document.addEventListener("visibilitychange", listener)
    return () => document.removeEventListener("visibilitychange", listener)
  }, [])
}
