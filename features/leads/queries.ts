import "server-only"

import { z } from "zod"

import { EXPORT_LEAD_SELECT, type ExportLead, type ExportList } from "@/lib/csv/export"
import { LEADS_PAGE_SIZE, pageCount, viewOffset, type LeadSort, type LeadView } from "@/lib/leads/view"
import { searchPattern } from "@/lib/search"
import type { LeadStatus } from "@/lib/status"
import { createClient } from "@/lib/supabase/server"

import { MAX_SELECTED_LEADS } from "./schemas"

/** Everything the row and its expanded view show, except the list's name. */
export const LEAD_FIELDS_SELECT =
  "id, list_id, company, phone, website_kind, website_url, booking_url, type, city, country, google_url, owner_name, email, facebook_url, instagram_url, working_hours, status, callback_at, demo_channel, demo_contact, demo_link, demo_note, demo_sent_at, agreed_price, lost_reason, follow_up_at, call_count, last_call_at, last_call_status, notes, pending_transfer_id, transfer:transfers!leads_pending_transfer_id_fkey(recipient:profiles!transfers_to_user_fkey(username))"

export const LEAD_ROW_SELECT = `${LEAD_FIELDS_SELECT}, lists(name)` as const

/**
 * Every lead query filters by `ownerId` itself. RLS isn't enough here: the
 * admin can also read callers' leads in active statuses, and those must not
 * show up in the admin's own lists, search or selection.
 */
type LeadScopeQuery = { ownerId: string; listId?: string }

/** The PostgREST filter methods used below, whatever the query selects. */
type Filterable = {
  eq(column: string, value: string): Filterable
  in(column: string, values: readonly string[]): Filterable
  or(filters: string): Filterable
  ilike(column: string, pattern: string): Filterable
}

/** Adds the owner, list, status, website and search filters. */
function filterLeads<Q>(query: Q, { ownerId, listId }: LeadScopeQuery, view: LeadView): Q {
  let q = (query as Filterable).eq("owner_id", ownerId)
  if (listId) q = q.eq("list_id", listId)
  if (view.statuses.length > 0) q = q.in("status", view.statuses)
  if (view.sites.includes("booking")) {
    // A lead with its own site can have a booking link as well.
    q = q.or(`website_kind.in.(${view.sites.join(",")}),booking_url.not.is.null`)
  } else if (view.sites.length > 0) {
    q = q.in("website_kind", view.sites)
  }
  const pattern = searchPattern(view.q)
  if (pattern) q = q.ilike("search_key", pattern)
  return q as Q
}

const SORT_COLUMN = {
  added: "created_at",
  company: "company",
  city: "city",
  status: "status",
  last_call: "last_call_at",
  callback: "callback_at",
} as const satisfies Record<LeadSort, string>

type WithTransfer = { transfer: { recipient: { username: string | null } } | null }

/** Who a lead in a pending transfer goes to: from the embedded `transfer` to `sending_to`. */
export function withSendingTo<T extends WithTransfer>({ transfer, ...lead }: T) {
  return { ...lead, sending_to: transfer?.recipient.username ?? null }
}

/** The list's name moves from the embedded `lists` to `list_name`. */
export function toLeadRow<T extends WithTransfer & { lists: { name: string } }>({
  lists,
  ...lead
}: T) {
  return { ...withSendingTo(lead), list_name: lists.name }
}

/** One page of the user's leads for a view, with the number that match. */
export async function queryLeads({
  view,
  ...scope
}: LeadScopeQuery & { view: LeadView }) {
  const supabase = await createClient()
  const offset = viewOffset(view)
  const { data, error, count } = await filterLeads(
    supabase.from("leads").select(LEAD_ROW_SELECT, { count: "exact" }),
    scope,
    view
  )
    .order(SORT_COLUMN[view.sort], { ascending: view.dir === "asc", nullsFirst: false })
    .order("created_at")
    .order("id")
    .range(offset, offset + LEADS_PAGE_SIZE - 1)

  if (error) {
    // "Requested range not satisfiable": the page is past the end.
    if (error.code === "PGRST103") {
      return { rows: [], total: await countLeads(scope, view) }
    }
    throw new Error(`queryLeads: ${error.message}`)
  }
  return {
    rows: data.map(toLeadRow),
    total: count ?? 0,
  }
}

/** One lead as the table, the card and the expanded view show it. */
export type LeadRow = Awaited<ReturnType<typeof queryLeads>>["rows"][number]

/**
 * A lead without its list's name. The admin can't read callers' lists, so this
 * is all there is of a caller's lead (`LEAD_FIELDS_SELECT`).
 */
export type LeadFields = Omit<LeadRow, "list_name">

async function countLeads(scope: LeadScopeQuery, view: LeadView): Promise<number> {
  const supabase = await createClient()
  const { count, error } = await filterLeads(
    supabase.from("leads").select("id", { count: "exact", head: true }),
    scope,
    view
  )
  if (error) throw new Error(`countLeads: ${error.message}`)
  return count ?? 0
}

/**
 * The page of the list, as it opens without a search, filter or sort, that has
 * this lead. Null if the lead isn't in the list, or isn't the user's.
 */
export async function findLeadPage(
  { ownerId, listId }: Required<LeadScopeQuery>,
  leadId: string
): Promise<number | null> {
  if (!z.uuid().safeParse(leadId).success) return null
  const supabase = await createClient()
  const { data: lead, error } = await supabase
    .from("leads")
    .select("created_at")
    .eq("id", leadId)
    .eq("owner_id", ownerId)
    .eq("list_id", listId)
    .maybeSingle()
  if (error) throw new Error(`findLeadPage: ${error.message}`)
  if (!lead) return null

  // Up to and including this lead, in the order of `queryLeads`.
  const at = `"${lead.created_at}"`
  const { count, error: countError } = await supabase
    .from("leads")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", ownerId)
    .eq("list_id", listId)
    .or(`created_at.lt.${at},and(created_at.eq.${at},id.lte.${leadId})`)
  if (countError) throw new Error(`findLeadPage: ${countError.message}`)
  return pageCount(count ?? 0)
}

export type MatchingLead = { id: string; status: LeadStatus }

/** PostgREST returns at most 1,000 rows per request. */
const READ_PAGE_SIZE = 1000

/** Ids of every lead that matches a view, up to the bulk-action limit. */
export async function listMatchingLeads({
  view,
  ...scope
}: LeadScopeQuery & { view: LeadView }): Promise<MatchingLead[]> {
  const supabase = await createClient()
  const out: MatchingLead[] = []
  while (out.length < MAX_SELECTED_LEADS) {
    const { data, error } = await filterLeads(
      supabase.from("leads").select("id, status"),
      scope,
      view
    )
      .order("created_at")
      .order("id")
      .range(out.length, Math.min(out.length + READ_PAGE_SIZE, MAX_SELECTED_LEADS) - 1)
    if (error) throw new Error(`listMatchingLeads: ${error.message}`)
    out.push(...data)
    if (data.length < READ_PAGE_SIZE) break
  }
  return out
}

/** Ids per request: PostgREST puts them in the URL. */
const ID_CHUNK = 100

/**
 * The user's leads with these ids, grouped by list (oldest lead first) for
 * the CSV export. Ids that aren't the user's simply drop out.
 */
export async function getLeadsForExport(
  ownerId: string,
  ids: readonly string[]
): Promise<ExportList[]> {
  const supabase = await createClient()
  const chunks: string[][] = []
  for (let i = 0; i < ids.length; i += ID_CHUNK) chunks.push(ids.slice(i, i + ID_CHUNK))

  const results = await Promise.all(
    chunks.map((chunk) =>
      supabase
        .from("leads")
        .select(`id, created_at, list_id, lists(name), ${EXPORT_LEAD_SELECT}` as const)
        .eq("owner_id", ownerId)
        .in("id", chunk)
    )
  )
  const leads = results.flatMap(({ data, error }) => {
    if (error) throw new Error(`getLeadsForExport: ${error.message}`)
    return data
  })
  // Plain comparison keeps the microseconds, which Date would round away.
  const key = (lead: (typeof leads)[number]) => `${lead.created_at} ${lead.id}`
  leads.sort((a, b) => (key(a) < key(b) ? -1 : 1))

  const lists = new Map<string, { name: string; leads: ExportLead[] }>()
  for (const { list_id, lists: list, ...lead } of leads) {
    const group = lists.get(list_id) ?? { name: list.name, leads: [] }
    group.leads.push(lead)
    lists.set(list_id, group)
  }
  return [...lists.values()]
}
