"use client"

import { useRefreshOnReturn } from "@/hooks/use-refresh-on-return"

/** Keeps the dashboard fresh when the user comes back to it. Renders nothing. */
export function DashboardRefresh() {
  useRefreshOnReturn()
  return null
}
