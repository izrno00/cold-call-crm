import "server-only"

import { cache } from "react"

import { LEAD_ROW_SELECT, toLeadRow, type LeadRow } from "@/features/leads/queries"
import type { DailyRow } from "@/lib/dashboard/period"
import { SECTION_LIMIT, type SectionId } from "@/lib/dashboard/sections"
import type { DashboardScope } from "@/lib/dashboard/view"
import type { LeadStatus } from "@/lib/status"
import { createClient } from "@/lib/supabase/server"
import { addDaysIn, startOfDayIn } from "@/lib/time"

/**
 * Dials, positive answers and sales per day, from the 1st of last month to
 * today in the user's timezone. Deduped per request: the cards and the graph
 * both use it.
 */
export const getDashboardDaily = cache(async (scope: DashboardScope): Promise<DailyRow[]> => {
  const supabase = await createClient()
  const { data, error } = await supabase
    .rpc("dashboard_daily", { p_scope: scope })
    .order("day")
  if (error) throw new Error(`getDashboardDaily: ${error.message}`)
  return data
})

export type CallbackCounts = {
  /** Callbacks for today that haven't been called, times already passed included. */
  today: number
  /** Callbacks whose time has passed, on any day. One missed today is in both. */
  overdue: number
}

export async function getDashboardCallbacks(scope: DashboardScope): Promise<CallbackCounts> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .rpc("dashboard_callbacks", { p_scope: scope })
    .single()
  if (error) throw new Error(`getDashboardCallbacks: ${error.message}`)
  return data
}

/** The month is the calendar month of today in the user's timezone. */
export type DashboardEarnings = {
  /** Commission on this month's sales. Null for the admin, who earns none. */
  earned_month: number | null
  /** Payments dated this month, for sales of any month. Null for the admin. */
  paid_month: number | null
  /** Commission not paid yet, on all sales: the caller's own, or the whole team's for the admin. */
  owed_total: number
  /** This month's sale amounts. Null for a caller, who never sees them. */
  revenue_month: number | null
}

/** The money under the cards. For the admin, only the revenue follows the scope. */
export async function getDashboardEarnings(scope: DashboardScope): Promise<DashboardEarnings> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .rpc("dashboard_earnings", { p_scope: scope })
    .single()
  if (error) throw new Error(`getDashboardEarnings: ${error.message}`)
  return data
}

export type WorkLists = {
  /** The leads of all three lists; `lib/dashboard/sections.ts` sorts them into lists. */
  leads: LeadRow[]
  /** How many leads each list has in all. Above the limit, only the first are in `leads`. */
  totals: Record<SectionId, number>
}

/**
 * The user's overdue callbacks, callbacks later today, and follow-ups that are
 * due or overdue (DB.md "Reminders"). Always filtered by the owner: the admin
 * can read callers' leads too. Two callback queries, so a long overdue list
 * can't push today's callbacks out.
 */
export async function getWorkLists(
  user: { id: string; timezone: string },
  now: Date,
): Promise<WorkLists> {
  const supabase = await createClient()
  const endOfToday = addDaysIn(startOfDayIn(now, user.timezone), 1, user.timezone)
  const ownLeads = () =>
    supabase.from("leads").select(LEAD_ROW_SELECT, { count: "exact" }).eq("owner_id", user.id)

  const [overdue, today, followUps] = await Promise.all([
    ownLeads()
      .eq("status", "call_later")
      .lt("callback_at", now.toISOString())
      .order("callback_at")
      .order("id")
      .limit(SECTION_LIMIT),
    ownLeads()
      .eq("status", "call_later")
      .gte("callback_at", now.toISOString())
      .lt("callback_at", endOfToday.toISOString())
      .order("callback_at")
      .order("id")
      .limit(SECTION_LIMIT),
    // Not by status: a No answer after a demo keeps the follow-up open.
    ownLeads()
      .lte("follow_up_at", now.toISOString())
      .order("follow_up_at")
      .order("id")
      .limit(SECTION_LIMIT),
  ])
  for (const { error } of [overdue, today, followUps]) {
    if (error) throw new Error(`getWorkLists: ${error.message}`)
  }
  return {
    leads: [overdue, today, followUps].flatMap(({ data }) => (data ?? []).map(toLeadRow)),
    totals: {
      overdue: overdue.count ?? 0,
      today: today.count ?? 0,
      follow_up: followUps.count ?? 0,
    },
  }
}

export type ActivityCall = {
  id: number
  company: string
  /** What the call resulted in, which may not be the lead's status any more. */
  status: LeadStatus
  at: string
  /** The lead, if the user may open it: it still exists and is their own. */
  leadId: string | null
  /** Who called, in the team's activity. */
  username?: string
}

const ACTIVITY_LIMIT = 6

/**
 * The latest calls, the user's own or everyone's, and the leads that can be
 * opened from them. Those are only ever the user's own.
 */
export async function getRecentActivity(
  userId: string,
  scope: DashboardScope,
): Promise<{ calls: ActivityCall[]; leads: LeadRow[] }> {
  const supabase = await createClient()
  const calls = supabase
    .from("status_changes")
    .select(
      `id, company, to_status, created_at, actor:profiles!status_changes_actor_id_fkey(username), lead:leads(${LEAD_ROW_SELECT})` as const,
    )
    .eq("is_dial", true)
    // Filters the embedded lead, not the calls: a lead that isn't the user's
    // own is null (the admin can read callers' leads, RLS alone won't do).
    .eq("lead.owner_id", userId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(ACTIVITY_LIMIT)
  // The admin can read everyone's calls, so "me" has to ask for its own.
  const { data, error } = await (scope === "team" ? calls : calls.eq("actor_id", userId))
  if (error) throw new Error(`getRecentActivity: ${error.message}`)

  const leads: LeadRow[] = []
  const activity = data.map(({ lead, actor, ...call }): ActivityCall => {
    const own = lead && toLeadRow(lead)
    if (own) leads.push(own)
    return {
      id: call.id,
      // The log keeps the name from the time of the call.
      company: own?.company ?? call.company,
      status: call.to_status,
      at: call.created_at,
      leadId: own?.id ?? null,
      username: scope === "team" ? (actor.username ?? undefined) : undefined,
    }
  })
  return { calls: activity, leads }
}
