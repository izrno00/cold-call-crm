import "server-only"

import { io } from "next/cache"

/**
 * The time of this request, to pass to `useNow`. `io()` keeps the clock read
 * out of prerendering, so call it inside a <Suspense> boundary.
 */
export async function serverNow(): Promise<number> {
  await io()
  return Date.now()
}
