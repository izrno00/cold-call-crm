import { useMemo, useSyncExternalStore } from "react"

const MINUTE_MS = 60_000

function startOfMinute(ms: number) {
  return ms - (ms % MINUTE_MS)
}

/** Calls back at the start of every minute, and when the tab is shown again. */
function subscribe(onChange: () => void) {
  let timer: ReturnType<typeof setTimeout>
  function schedule() {
    timer = setTimeout(() => {
      onChange()
      schedule()
    }, MINUTE_MS - (Date.now() % MINUTE_MS))
  }
  schedule()
  // Timers are slowed down or stopped in a hidden tab.
  document.addEventListener("visibilitychange", onChange)
  return () => {
    clearTimeout(timer)
    document.removeEventListener("visibilitychange", onChange)
  }
}

const getSnapshot = () => startOfMinute(Date.now())

/**
 * The current time to the minute, updated every minute. `serverNow` (from
 * `lib/server-now.ts`) is used for the server HTML and for hydration, so
 * relative times are the same in both.
 */
export function useNow(serverNow: number): Date {
  const ms = useSyncExternalStore(subscribe, getSnapshot, () => startOfMinute(serverNow))
  return useMemo(() => new Date(ms), [ms])
}
