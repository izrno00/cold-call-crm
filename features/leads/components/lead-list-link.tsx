"use client"

import Link from "next/link"

import type { LeadRow } from "../queries"
import { useLeadDisplay } from "./lead-display-context"

/** The lead's list, under its company. Only where leads of several lists are shown. */
export function LeadListLink({ lead }: { lead: Pick<LeadRow, "list_id" | "list_name"> }) {
  const { showList } = useLeadDisplay()
  if (!showList) return null
  return (
    <Link
      href={`/lists/${lead.list_id}`}
      className="block w-fit max-w-full text-xs break-words text-muted-foreground underline underline-offset-4 hover:text-foreground"
    >
      {lead.list_name}
    </Link>
  )
}
