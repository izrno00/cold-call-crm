"use client"

import { createContext, use } from "react"

/** What the cells of every row and card need besides the lead itself. */
export type LeadDisplay = {
  /** The current time, to the minute. */
  now: Date
  /** The user's timezone. */
  timezone: string
  /** Name each lead's list: the view covers all of the user's lists. */
  showList: boolean
}

export const LeadDisplayContext = createContext<LeadDisplay | null>(null)

export function useLeadDisplay(): LeadDisplay {
  const display = use(LeadDisplayContext)
  if (!display) throw new Error("useLeadDisplay needs a LeadDisplayContext above it")
  return display
}
