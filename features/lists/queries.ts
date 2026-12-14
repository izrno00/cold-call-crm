import "server-only"

import { listSendingLists, type ListSending } from "@/features/transfers/queries"
import {
  EXPORT_LEAD_SELECT,
  type ExportLead,
  type ExportList,
} from "@/lib/csv/export"
import type { Tables } from "@/lib/supabase/database.types"
import { createClient } from "@/lib/supabase/server"

export type ListSummary = {
  id: string
  name: string
  note: string | null
  source: Tables<"lists">["source"]
  leadCount: number
  createdAt: string
  sentByUsername: string | null
  /** The whole list waits in a pending transfer. */
  sending: ListSending | null
}

type SummaryRow = Tables<"list_summaries">

// The view's columns are all typed nullable; they never are for real rows.
function toSummary(
  row: SummaryRow,
  sending: ReadonlyMap<string, ListSending>
): ListSummary {
  const id = row.id!
  return {
    id,
    name: row.name!,
    note: row.note,
    source: row.source!,
    leadCount: row.lead_count ?? 0,
    createdAt: row.created_at!,
    sentByUsername: row.sent_by_username,
    sending: sending.get(id) ?? null,
  }
}

const SUMMARY_COLUMNS =
  "id, name, note, source, lead_count, created_at, sent_by_username"

/** The signed-in user's lists, newest first. RLS: owner only. */
export async function listLists(userId: string): Promise<ListSummary[]> {
  const supabase = await createClient()
  const [{ data, error }, sending] = await Promise.all([
    supabase
      .from("list_summaries")
      .select(SUMMARY_COLUMNS)
      .order("created_at", { ascending: false }),
    listSendingLists(userId),
  ])
  if (error) throw new Error(`listLists: ${error.message}`)
  return (data as SummaryRow[]).map((row) => toSummary(row, sending))
}

/** One list, or null if it doesn't exist or isn't visible to the user. */
export async function getList(
  id: string,
  userId: string
): Promise<ListSummary | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("list_summaries")
    .select(SUMMARY_COLUMNS)
    .eq("id", id)
    .maybeSingle()
  // A malformed uuid is just "not found" for the page.
  if (error) {
    if (error.code === "22P02") return null
    throw new Error(`getList: ${error.message}`)
  }
  return data ? toSummary(data as SummaryRow, await listSendingLists(userId, id)) : null
}

/** PostgREST returns at most 1,000 rows per request, so leads are paged. */
const EXPORT_PAGE_SIZE = 1000

/**
 * Lists and their leads for the CSV export, in the order of `ids`. RLS
 * hides other users' lists, and leads are read only from the lists found,
 * so ids the user doesn't own simply drop out.
 */
export async function getExportLists(ids: string[]): Promise<ExportList[]> {
  const supabase = await createClient()
  const { data: lists, error } = await supabase
    .from("lists")
    .select("id, name")
    .in("id", ids)
  if (error) throw new Error(`getExportLists: ${error.message}`)
  if (lists.length === 0) return []

  const found = new Map(lists.map((l) => [l.id, { name: l.name, leads: [] as ExportLead[] }]))
  for (let from = 0; ; from += EXPORT_PAGE_SIZE) {
    const { data, error: leadsError } = await supabase
      .from("leads")
      .select(`list_id, ${EXPORT_LEAD_SELECT}` as const)
      .in("list_id", [...found.keys()])
      .order("created_at")
      .order("id")
      .range(from, from + EXPORT_PAGE_SIZE - 1)
    if (leadsError) throw new Error(`getExportLists: ${leadsError.message}`)
    for (const { list_id, ...lead } of data) found.get(list_id)?.leads.push(lead)
    if (data.length < EXPORT_PAGE_SIZE) break
  }

  return ids.flatMap((id) => {
    const list = found.get(id)
    return list ? [list] : []
  })
}
