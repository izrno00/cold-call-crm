"use client"

import { useEffect, useState } from "react"

import { createClient } from "@/lib/supabase/client"
import { normalizeUsername, USERNAME_PATTERN } from "@/lib/username"

export type UsernameStatus =
  | "idle" // empty
  | "invalid" // wrong format
  | "unchanged" // same as the user's current username
  | "checking"
  | "available"
  | "taken"

/**
 * Live "is this username free?" check, debounced 400 ms. A plain RLS-scoped
 * read: profiles are readable by every signed-in user, and username is citext
 * (case-insensitive). The database unique index is still the real guard.
 */
export function useUsernameCheck(
  value: string,
  current?: string | null
): UsernameStatus {
  const name = normalizeUsername(value)
  const [result, setResult] = useState<{ name: string; taken: boolean } | null>(
    null
  )

  const localStatus: UsernameStatus | null = !name
    ? "idle"
    : !USERNAME_PATTERN.test(name)
      ? "invalid"
      : name === current
        ? "unchanged"
        : null

  useEffect(() => {
    if (localStatus) return
    let cancelled = false
    const timer = setTimeout(async () => {
      const { data, error } = await createClient()
        .from("profiles")
        .select("id")
        .eq("username", name)
        .limit(1)
      if (cancelled) return
      // On a network error, say nothing; the save will still catch a clash.
      setResult({ name, taken: !error && data.length > 0 })
    }, 400)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [name, localStatus])

  if (localStatus) return localStatus
  if (result?.name !== name) return "checking"
  return result.taken ? "taken" : "available"
}
