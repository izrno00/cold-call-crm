import { useLayoutEffect, useState } from "react"

/**
 * State for what a dialog or menu is showing (a lead being edited, say). Next
 * keeps a page mounted but hidden after navigation, so it would still be open
 * on return. This resets it to `initial` when the page is hidden.
 */
export function useTransientState<T>(initial: T) {
  const [value, setValue] = useState(initial)
  // The cleanup runs when the page is hidden, or unmounted.
  useLayoutEffect(
    () => () => setValue(initial),
    // `initial` is a constant (`false`, `null`) at every call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  return [value, setValue] as const
}

/** Open state for menus and dialogs, closed when the page is hidden. */
export function useTransientOpen() {
  return useTransientState(false)
}
