import type { LeadStatus, WebsiteKind } from "../status"
import { LEADS_PAGE_SIZE, type LeadView } from "./view"

type Row = {
  id: string
  status: LeadStatus
  website_kind: WebsiteKind
  booking_url: string | null
}

/** The rows on screen, plus which of them were changed in this view. */
export type LeadRows<T> = {
  rows: readonly T[]
  changed: ReadonlySet<string>
}

export function freshRows<T>(rows: readonly T[]): LeadRows<T> {
  return { rows, changed: new Set() }
}

/** Applies an action's result to one row and marks it as changed. */
export function patchRow<T extends { id: string }>(
  state: LeadRows<T>,
  id: string,
  patch: Partial<T>,
): LeadRows<T> {
  if (!state.rows.some((row) => row.id === id)) return state
  return {
    rows: state.rows.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    changed: new Set(state.changed).add(id),
  }
}

export function removeRows<T extends { id: string }>(
  state: LeadRows<T>,
  ids: ReadonlySet<string>,
): LeadRows<T> {
  return {
    rows: state.rows.filter((row) => !ids.has(row.id)),
    changed: new Set([...state.changed].filter((id) => !ids.has(id))),
  }
}

/**
 * The server rendered the same page again. Rows changed in this view keep
 * their position, even if the server no longer returns them because they left
 * the filter. The server's copy of a row wins when there is one. The result is
 * at most one page long, so rows pulled in from the next page don't pile up.
 */
export function mergeServerRows<T extends { id: string }>(
  state: LeadRows<T>,
  server: readonly T[],
): LeadRows<T> {
  const fresh = new Map(server.map((row) => [row.id, row]))
  const merged = server.filter((row) => !state.changed.has(row.id))
  state.rows.forEach((row, index) => {
    if (!state.changed.has(row.id)) return
    merged.splice(Math.min(index, merged.length), 0, fresh.get(row.id) ?? row)
  })
  return { rows: merged.slice(0, LEADS_PAGE_SIZE), changed: state.changed }
}

/** Same rules as the status and website filters in `queryLeads`. */
export function matchesFilters(
  row: Row,
  view: Pick<LeadView, "statuses" | "sites">,
): boolean {
  const { statuses, sites } = view
  return (
    (statuses.length === 0 || statuses.includes(row.status)) &&
    (sites.length === 0 ||
      sites.includes(row.website_kind) ||
      (sites.includes("booking") && row.booking_url !== null))
  )
}

/**
 * How many rows on screen left the filter since the page loaded. The search
 * text isn't re-checked: a call never changes the fields it looks at.
 */
export function countLeft<T extends Row>(
  state: LeadRows<T>,
  view: Pick<LeadView, "statuses" | "sites">,
): number {
  return state.rows.filter(
    (row) => state.changed.has(row.id) && !matchesFilters(row, view),
  ).length
}
