import { useEffect, useEffectEvent, useRef } from "react"

/**
 * Next keeps a page mounted but hidden after navigation, with the state it had
 * (guides/preserving-ui-state.md). The returned ref says whether this one is
 * hidden (or gone); `onShownAgain` runs when the user comes back to it.
 */
export function usePageHidden(onShownAgain: () => void) {
  const hidden = useRef(false)
  const shownAgain = useEffectEvent(onShownAgain)

  useEffect(() => {
    if (hidden.current) {
      hidden.current = false
      shownAgain()
    }
    // The cleanup runs when the page is hidden, or unmounted.
    return () => {
      hidden.current = true
    }
  }, [])

  return hidden
}
