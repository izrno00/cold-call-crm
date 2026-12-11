import type { RawRow } from "./columns"
import { findInFileDuplicates } from "./dedupe"
import { mapRow, type LeadDraft } from "./map-row"
import type { ParsedRow } from "./read"

/**
 * The import plan shared by the browser preview and the server action:
 * which rows are skipped automatically, and which rows end up imported or
 * skipped once the user's ticks are applied. Pure and deterministic, so the
 * server can run it again on what the browser sends.
 */

/** A lead already in the team's lists (from `find_duplicates`). */
export type TeamMatch = { list: string; username: string }

/** One row of `find_duplicates`. */
export type DuplicateKeyMatch = {
  key: string
  kind: string
  list_name: string
  owner_username: string
}

export type AutoSkip =
  | { reason: "no_name" }
  | { reason: "no_phone" }
  | { reason: "closed"; closed: "temporarily" | "permanently" }
  | { reason: "duplicate"; match: TeamMatch }
  | { reason: "duplicate"; inFileOf: number }

export type AnalyzedRow = {
  rowNumber: number
  data: RawRow
  draft: LeadDraft
  /** Why the row is skipped unless the user ticks it back in. */
  auto: AutoSkip | null
}

export type SkipReason = "duplicate" | "no_phone" | "no_name" | "closed" | "unticked"

/** As stored in `imports.skipped_rows`. */
export type SkippedRow = {
  row: number
  reason: SkipReason
  match?: TeamMatch | { row: number }
  data: RawRow
}

export type RowDecision = {
  /** Ticked: import the row. */
  include: boolean
  /** Ticked although the preview showed it as skipped ("import anyway"). */
  override: boolean
}

/** Invalid rows can't be checked for duplicates or imported anyway. */
function isInvalid(auto: AutoSkip | null) {
  return auto?.reason === "no_name" || auto?.reason === "no_phone" || auto?.reason === "closed"
}

/**
 * Maps every row and marks the automatic skips that need no database:
 * no name, no phone, closed, and duplicates of an earlier row in the file.
 */
export function analyzeRows(rows: readonly ParsedRow[]): AnalyzedRow[] {
  const mapped = rows.map(({ rowNumber, data }) => {
    const { draft, skip, closed } = mapRow(data, rowNumber)
    let auto: AutoSkip | null = null
    if (skip === "closed") auto = { reason: "closed", closed: closed ?? "temporarily" }
    else if (skip) auto = { reason: skip }
    return { rowNumber, data, draft, auto }
  })

  const inFile = findInFileDuplicates(
    mapped.filter((r) => r.auto === null).map((r) => r.draft)
  )
  return mapped.map((r) => {
    const dup = inFile.get(r.rowNumber)
    return dup ? { ...r, auto: { reason: "duplicate", inFileOf: dup.of } } : r
  })
}

/** The unique place IDs and phones to look up team-wide. */
export function duplicateLookupKeys(rows: readonly AnalyzedRow[]): {
  placeIds: string[]
  phones: string[]
} {
  const placeIds = new Set<string>()
  const phones = new Set<string>()
  for (const r of rows) {
    if (isInvalid(r.auto)) continue
    if (r.draft.place_id) placeIds.add(r.draft.place_id)
    if (r.draft.phone_normalized) phones.add(r.draft.phone_normalized)
  }
  return { placeIds: [...placeIds], phones: [...phones] }
}

/**
 * Marks rows that match a lead already in the team's lists, by place ID
 * first, then phone. A team match wins over an in-file duplicate.
 */
export function applyTeamMatches(
  rows: readonly AnalyzedRow[],
  matches: readonly DuplicateKeyMatch[]
): AnalyzedRow[] {
  const byPlace = new Map<string, TeamMatch>()
  const byPhone = new Map<string, TeamMatch>()
  for (const m of matches) {
    const match = { list: m.list_name, username: m.owner_username }
    if (m.kind === "place_id") byPlace.set(m.key, match)
    else if (m.kind === "phone") byPhone.set(m.key, match)
  }

  return rows.map((r) => {
    if (isInvalid(r.auto)) return r
    const match =
      (r.draft.place_id ? byPlace.get(r.draft.place_id) : undefined) ??
      (r.draft.phone_normalized ? byPhone.get(r.draft.phone_normalized) : undefined)
    return match ? { ...r, auto: { reason: "duplicate", match } } : r
  })
}

/** Whether the user can tick the row. A row with no name can't be a lead. */
export function canImport(row: AnalyzedRow) {
  return row.auto?.reason !== "no_name"
}

/** The default tick: rows that aren't skipped automatically. */
export function defaultDecision(row: AnalyzedRow): RowDecision {
  return { include: row.auto === null, override: false }
}

function toSkipped(row: AnalyzedRow): SkippedRow {
  const { auto } = row
  const base = { row: row.rowNumber, data: row.data }
  if (!auto) return { ...base, reason: "unticked" }
  if (auto.reason === "duplicate") {
    return {
      ...base,
      reason: "duplicate",
      match: "match" in auto ? auto.match : { row: auto.inFileOf },
    }
  }
  return { ...base, reason: auto.reason }
}

/**
 * Applies the user's ticks. A row is imported when it's ticked and either
 * isn't skipped automatically, or was ticked as "import anyway" (override).
 * So a row that became a duplicate after the preview (on the server) is
 * skipped unless the user had already chosen to import it anyway.
 */
export function resolveImport(
  rows: readonly AnalyzedRow[],
  decisions: ReadonlyMap<number, RowDecision>
): { drafts: LeadDraft[]; skipped: SkippedRow[] } {
  const drafts: LeadDraft[] = []
  const skipped: SkippedRow[] = []
  for (const row of rows) {
    const decision = decisions.get(row.rowNumber) ?? defaultDecision(row)
    const imported =
      canImport(row) && decision.include && (row.auto === null || decision.override)
    if (imported) drafts.push(row.draft)
    else skipped.push(toSkipped(row))
  }
  return { drafts, skipped }
}

export type ImportCounts = {
  total: number
  toImport: number
  duplicate: number
  closed: number
  noPhone: number
  noName: number
  unticked: number
}

export function countImport(
  total: number,
  plan: { drafts: readonly unknown[]; skipped: readonly SkippedRow[] }
): ImportCounts {
  const counts: ImportCounts = {
    total,
    toImport: plan.drafts.length,
    duplicate: 0,
    closed: 0,
    noPhone: 0,
    noName: 0,
    unticked: 0,
  }
  for (const s of plan.skipped) {
    if (s.reason === "duplicate") counts.duplicate++
    else if (s.reason === "closed") counts.closed++
    else if (s.reason === "no_phone") counts.noPhone++
    else if (s.reason === "no_name") counts.noName++
    else counts.unticked++
  }
  return counts
}

function closedLabel(status: string | undefined) {
  return status?.trim().toUpperCase() === "CLOSED_PERMANENTLY"
    ? "Closed permanently"
    : "Closed temporarily"
}

/**
 * The reason shown next to a skipped row, e.g. "Duplicate · in Osijek
 * salons of ivan" or "Duplicate in this file (row 3)". `me` is the current
 * username, so a match in the user's own list reads "of you".
 */
export function skipReasonLabel(skipped: Omit<SkippedRow, "row">, me?: string): string {
  switch (skipped.reason) {
    case "duplicate": {
      const match = skipped.match
      if (match && "row" in match) return `Duplicate in this file (row ${match.row})`
      if (match) {
        const who = match.username === me ? "you" : match.username
        return `Duplicate · in ${match.list} of ${who}`
      }
      return "Duplicate"
    }
    case "no_phone":
      return "No phone"
    case "no_name":
      return "No name"
    case "closed":
      return closedLabel(skipped.data.business_status)
    case "unticked":
      return "Unticked"
  }
}

/** The same label for a row in the preview (before the import). */
export function autoSkipLabel(row: AnalyzedRow, me?: string): string | null {
  if (!row.auto) return null
  return skipReasonLabel(toSkipped(row), me)
}
