"use client"

import { createContext, use } from "react"

import type { LeadStatus } from "@/lib/status"

import type { LeadRow } from "../queries"

/** What the status menu on a row or card needs from the page around it. */
export type LeadStatusActions = {
  pick: (lead: LeadRow, status: LeadStatus) => void
  /** Ids of leads whose status is being saved. */
  saving: ReadonlySet<string>
  /** Offer Demo sent and Sold: the admin, whose pages list only their own leads. */
  isAdmin: boolean
}

export const LeadStatusContext = createContext<LeadStatusActions | null>(null)

export function useLeadStatusActions(): LeadStatusActions {
  const actions = use(LeadStatusContext)
  if (!actions) throw new Error("useLeadStatusActions needs a LeadStatusContext above it")
  return actions
}
