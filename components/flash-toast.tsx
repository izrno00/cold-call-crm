"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect } from "react"
import { toast } from "sonner"

/**
 * One-off messages after a redirect (`?toast=<key>`), e.g. from email links
 * or actions that end in redirect(). Shows the toast, then drops the param.
 */
const MESSAGES: Record<string, { type: "success" | "error"; text: string }> = {
  welcome: { type: "success", text: "Welcome to CallScan" },
  password_updated: { type: "success", text: "Password updated" },
  email_updated: { type: "success", text: "Email updated" },
  link_invalid: {
    type: "error",
    text: "This link has expired or was already used.",
  },
}

export function FlashToast() {
  const searchParams = useSearchParams()
  const pathname = usePathname()
  const router = useRouter()
  const key = searchParams.get("toast")

  useEffect(() => {
    if (!key) return
    const message = MESSAGES[key]
    // The id dedupes the toast if the effect runs twice (Strict Mode).
    if (message) toast[message.type](message.text, { id: `flash-${key}` })

    const params = new URLSearchParams(searchParams)
    params.delete("toast")
    const query = params.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [key, pathname, router, searchParams])

  return null
}
