import "server-only"

import {
  EXPORT_LEAD_SELECT,
  type ExportLead,
  type ExportList,
} from "@/lib/csv/export"
import type { Tables } from "@/lib/supabase/database.types"
import { createClient } from "@/lib/supabase/server"

import { LEADS_PAGE_SIZE } from "./schemas"

export type ListSummary = {
  id: string
  name: string
  note: string | null
  source: Tables<"lists">["source"]
  leadCount: number
  createdAt: string
  sentByUsername: string | null
}

type SummaryRow = Tables<"list_summaries">

// The view's columns are all typed nullable; they never are for real rows.
function toSummary(row: SummaryRow): ListSummary {
  return {
    id: row.id!,
    name: row.name!,
    note: row.note,
    source: row.source!,
    leadCount: row.lead_count ?? 0,
    createdAt: row.created_at!,
    sentByUsername: row.sent_by_username,
  }
}

const SUMMARY_COLUMNS =
  "id, name, note, source, lead_count, created_at, sent_by_username"

/** The signed-in user's lists, newest first. RLS: owner only. */
export async function listLists(): Promise<ListSummary[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("list_summaries")
    .select(SUMMARY_COLUMNS)
    .order("created_at", { ascending: false })
  if (error) throw new Error(`listLists: ${error.message}`)
  return (data as SummaryRow[]).map(toSummary)
}

/** One list, or null if it doesn't exist or isn't visible to the user. */
export async function getList(id: string): Promise<ListSummary | null> {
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
  return data ? toSummary(data as SummaryRow) : null
}

export type LeadRow = Pick<
  Tables<"leads">,
  | "id"
  | "company"
  | "phone"
  | "website_kind"
  | "website_url"
  | "booking_url"
  | "type"
  | "city"
  | "status"
>

/** One page of a list's leads, oldest first (stable order), with the total. */
export async function listLeadsPage(
  listId: string,
  page: number
): Promise<{ rows: LeadRow[]; total: number }> {
  const supabase = await createClient()
  const from = (page - 1) * LEADS_PAGE_SIZE
  const { data, error, count } = await supabase
    .from("leads")
    .select(
      "id, company, phone, website_kind, website_url, booking_url, type, city, status",
      { count: "exact" }
    )
    .eq("list_id", listId)
    .order("created_at")
    .order("id")
    .range(from, from + LEADS_PAGE_SIZE - 1)
  if (error) throw new Error(`listLeadsPage: ${error.message}`)
  return { rows: data, total: count ?? 0 }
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
