import { leadReminder } from "../leads/reminder"
import type { LeadStatus } from "../status"
import { todayIn } from "../time"

/** The three work lists of the dashboard (PRD §6.3). */
export type SectionId = "overdue" | "today" | "follow_up"

/** The most leads loaded for one list, also for its full view. */
export const SECTION_LIMIT = 200

type Lead = {
  id: string
  status: LeadStatus
  callback_at: string | null
  follow_up_at: string | null
}

/**
 * The list a lead belongs to now: a callback whose time has passed, a callback
 * later today, or a follow-up that is due or overdue. It follows the line
 * under the status badge, so the list and the label can't disagree.
 */
export function sectionOf(
  lead: Omit<Lead, "id">,
  now: Date,
  timeZone: string,
): SectionId | null {
  const reminder = leadReminder(lead, now, timeZone)
  if (!reminder || reminder.state === "upcoming") return null
  if (lead.follow_up_at !== null) return "follow_up"
  return reminder.state === "overdue" ? "overdue" : "today"
}

/**
 * A lead that was just called keeps its list and its place there until the
 * Undo time ends, whatever its new status is. `at` is the time it had there.
 */
export type Hold = { section: SectionId; at: string }
export type Holds = ReadonlyMap<string, Hold>

/** Where to hold a lead that is about to change; null if it is in no list. */
export function holdFor(lead: Omit<Lead, "id">, now: Date, timeZone: string): Hold | null {
  const section = sectionOf(lead, now, timeZone)
  const at = section === "follow_up" ? lead.follow_up_at : lead.callback_at
  return section && at ? { section, at } : null
}

/** The leads on the dashboard. `stale` ones were kept, but the server no longer returns them. */
export type WorkLeads<T> = {
  byId: ReadonlyMap<string, T>
  stale: ReadonlySet<string>
}

export function freshLeads<T extends { id: string }>(server: readonly T[]): WorkLeads<T> {
  return { byId: new Map(server.map((lead) => [lead.id, lead])), stale: new Set() }
}

/**
 * The server sent the lists again. Its leads replace the ones here, except that
 * - a lead in `keep` (just called, or open in the panel) stays if it is missing;
 * - a lead in `saving` keeps its new status, which the server may not have yet.
 */
export function mergeLeads<T extends { id: string }>(
  state: WorkLeads<T>,
  server: readonly T[],
  { keep, saving }: { keep: ReadonlySet<string>; saving: ReadonlySet<string> },
): WorkLeads<T> {
  const byId = new Map(server.map((lead) => [lead.id, lead]))
  const stale = new Set<string>()
  for (const [id, lead] of state.byId) {
    if (byId.has(id)) {
      if (saving.has(id)) byId.set(id, lead)
    } else if (keep.has(id) || saving.has(id)) {
      byId.set(id, lead)
      stale.add(id)
    }
  }
  return { byId, stale }
}

/** Applies a change to one lead. A lead that isn't here is left to the next refresh. */
export function patchWorkLead<T extends { id: string }>(
  state: WorkLeads<T>,
  id: string,
  patch: Partial<T>,
): WorkLeads<T> {
  const lead = state.byId.get(id)
  if (!lead) return state
  return { ...state, byId: new Map(state.byId).set(id, { ...lead, ...patch }) }
}

/** A change was undone, so the lead is an ordinary one again, also before the server says so. */
export function unstale<T>(state: WorkLeads<T>, id: string): WorkLeads<T> {
  if (!state.stale.has(id)) return state
  return { ...state, stale: new Set([...state.stale].filter((other) => other !== id)) }
}

/**
 * The lists: overdue callbacks oldest first, today's callbacks by time, and
 * follow-ups oldest first, which puts the overdue ones on top.
 */
export function buildSections<T extends Lead>(
  { byId, stale }: WorkLeads<T>,
  holds: Holds,
  now: Date,
  timeZone: string,
): Record<SectionId, T[]> {
  const found: Record<SectionId, { lead: T; at: number }[]> = {
    overdue: [],
    today: [],
    follow_up: [],
  }
  for (const [id, lead] of byId) {
    const place = holds.get(id) ?? (stale.has(id) ? null : holdFor(lead, now, timeZone))
    if (place) found[place.section].push({ lead, at: Date.parse(place.at) })
  }
  const ordered = (section: SectionId) =>
    found[section]
      .sort((a, b) => a.at - b.at || (a.lead.id < b.lead.id ? -1 : 1))
      .map(({ lead }) => lead)
  return {
    overdue: ordered("overdue"),
    today: ordered("today"),
    follow_up: ordered("follow_up"),
  }
}

/**
 * Whether time alone changed what the dashboard should show: a new day, or a
 * callback that went from Today to Overdue. The cards are counted by the
 * server, so they need a refresh to agree with the lists.
 */
export function clockMovedLeads(
  leads: Iterable<Omit<Lead, "id">>,
  before: Date,
  now: Date,
  timeZone: string,
): boolean {
  if (todayIn(before, timeZone) !== todayIn(now, timeZone)) return true
  for (const lead of leads) {
    if (sectionOf(lead, before, timeZone) !== sectionOf(lead, now, timeZone)) return true
  }
  return false
}
