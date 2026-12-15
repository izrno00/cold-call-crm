import { cleanQuery } from "../search"
import {
  LEAD_STATUSES,
  WEBSITE_KINDS,
  type LeadStatus,
  type WebsiteKind,
} from "../status"

/** Rows per page (PRD §7.3). */
export const LEADS_PAGE_SIZE = 50

/** Far beyond any real list; keeps the offset a sane number. */
const MAX_PAGE = 100_000

/** `added` is the default: oldest first, which is the file's row order. */
export const LEAD_SORTS = [
  "added",
  "company",
  "city",
  "status",
  "last_call",
  "callback",
] as const
export type LeadSort = (typeof LEAD_SORTS)[number]
export type SortDir = "asc" | "desc"

export const LEAD_SORT_LABEL: Record<LeadSort, string> = {
  added: "Date added",
  company: "Company",
  city: "City",
  status: "Status",
  last_call: "Last call",
  callback: "Callback time",
}

/** What the lead table shows. It lives in the URL. */
export type LeadView = {
  q: string
  /** Empty = every status. */
  statuses: readonly LeadStatus[]
  /** Empty = every kind. */
  sites: readonly WebsiteKind[]
  sort: LeadSort
  dir: SortDir
  page: number
  /**
   * Rows on earlier pages that stopped matching the filter while the user
   * worked through them. The query starts that many rows earlier, so the next
   * page doesn't skip leads.
   */
  shift: number
}

export const DEFAULT_LEAD_VIEW: LeadView = {
  q: "",
  statuses: [],
  sites: [],
  sort: "added",
  dir: "asc",
  page: 1,
  shift: 0,
}

type Params = Record<string, string | string[] | undefined>

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? ""
}

/** Known values only, without repeats, in the order of `known`. */
function pick<T extends string>(raw: string, known: readonly T[]): T[] {
  const wanted = new Set(raw.split(","))
  return known.filter((value) => wanted.has(value))
}

function wholeNumber(raw: string): number | null {
  return /^\d{1,9}$/.test(raw) ? Number(raw) : null
}

function clampShift(shift: number, page: number): number {
  return Math.min(Math.max(shift, 0), (page - 1) * LEADS_PAGE_SIZE)
}

/** Reads a view from the URL. Unknown or broken values are dropped. */
export function parseLeadView(params: Params): LeadView {
  const sort = LEAD_SORTS.find((s) => s === first(params.sort)) ?? "added"
  const page = Math.min(Math.max(wholeNumber(first(params.page)) ?? 1, 1), MAX_PAGE)
  return {
    q: cleanQuery(first(params.q)),
    statuses: pick(first(params.status), LEAD_STATUSES),
    sites: pick(first(params.site), WEBSITE_KINDS),
    sort,
    dir: first(params.dir) === "desc" ? "desc" : "asc",
    page,
    shift: clampShift(wholeNumber(first(params.shift)) ?? 0, page),
  }
}

/** The view as a query string (`?…`, or `""` for the default view). */
export function leadViewSearch(view: LeadView): string {
  const params = new URLSearchParams()
  if (view.q) params.set("q", view.q)
  if (view.statuses.length > 0) params.set("status", view.statuses.join(","))
  if (view.sites.length > 0) params.set("site", view.sites.join(","))
  if (view.sort !== "added" || view.dir !== "asc") {
    params.set("sort", view.sort)
    if (view.dir === "desc") params.set("dir", "desc")
  }
  if (view.page > 1) params.set("page", String(view.page))
  if (view.shift > 0) params.set("shift", String(view.shift))
  const search = params.toString().replaceAll("%2C", ",")
  return search ? `?${search}` : ""
}

/**
 * The link that opens one lead in its list: the page finds the lead's page in the
 * table, expands it, and then drops `lead` from the URL.
 */
export function leadHref(listId: string, leadId: string): string {
  return `/lists/${listId}?lead=${leadId}`
}

export type ViewChange = Partial<Omit<LeadView, "page" | "shift">>

/** Changes the filter, search or sort, which always goes back to page 1. */
export function changeView(view: LeadView, change: ViewChange): LeadView {
  return { ...view, ...change, page: 1, shift: 0 }
}

/** Search and filters only: the selection is kept while this stays the same. */
export function filterKey(view: LeadView): string {
  return leadViewSearch({ ...DEFAULT_LEAD_VIEW, q: view.q, statuses: view.statuses, sites: view.sites })
}

/** A status or website filter is set, whatever the search. */
export function hasFilters(view: LeadView): boolean {
  return view.statuses.length > 0 || view.sites.length > 0
}

export function isFiltered(view: LeadView): boolean {
  return view.q !== "" || hasFilters(view)
}

/** Rows to skip in the query. */
export function viewOffset(view: Pick<LeadView, "page" | "shift">): number {
  return Math.max((view.page - 1) * LEADS_PAGE_SIZE - view.shift, 0)
}

/** Number of pages. `total` is what matches now, so rows that left are added back. */
export function pageCount(total: number, shift = 0): number {
  return Math.max(1, Math.ceil((total + shift) / LEADS_PAGE_SIZE))
}

/** "51–100" of `total`, 1-based; `null` when the page has no rows. */
export function pageRange(
  view: Pick<LeadView, "page" | "shift">,
  total: number,
): { from: number; to: number } | null {
  const offset = viewOffset(view)
  if (offset >= total) return null
  return { from: offset + 1, to: Math.min(offset + LEADS_PAGE_SIZE, total) }
}

/**
 * The view for another page. `left` is how many rows on the current page no
 * longer match the filter; only later pages have to make up for them.
 */
export function goToPage(view: LeadView, page: number, left: number): LeadView {
  const shift = page > view.page ? view.shift + left : view.shift
  return { ...view, page, shift: clampShift(shift, page) }
}
