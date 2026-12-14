import "server-only"

import { LEAD_FIELDS_SELECT, withSendingTo, type LeadFields } from "@/features/leads/queries"
import { getFirstSaleDay } from "@/features/sales/queries"
import { QUEUE_LIMIT, WAITING_STATUSES, type QueueTab } from "@/lib/admin/queue"
import type { DeactivationPreview, LostReasonCounts } from "@/lib/admin/users"
import { firstDay, monthOf, monthsSince } from "@/lib/months"
import type { Database } from "@/lib/supabase/database.types"
import { createClient } from "@/lib/supabase/server"
import { todayIn } from "@/lib/time"

/** Whose lead it is. Times that belong to the lead follow their timezone. */
export type LeadOwner = { id: string; username: string; timezone: string }

/** A lead of anyone in the team, for the admin. */
export type TeamLead = LeadFields & { status_changed_at: string | null; owner: LeadOwner }

/**
 * The admin can't read callers' lists, so this has no `lists(name)`: it would be
 * null for their leads.
 */
const TEAM_LEAD_SELECT =
  `${LEAD_FIELDS_SELECT}, status_changed_at, owner:profiles!leads_owner_id_fkey(id, username, timezone)` as const

/** The generated types allow a missing username, but only an onboarded user has leads. */
function toTeamLead<
  T extends Parameters<typeof withSendingTo>[0] & {
    owner: { id: string; username: string | null; timezone: string }
  },
>(lead: T) {
  return { ...withSendingTo(lead), owner: { ...lead.owner, username: lead.owner.username ?? "a caller" } }
}

/** The leads of one tab of the queue, of everyone in the team, oldest first (PRD §9.4). */
export async function listQueue(tab: QueueTab): Promise<TeamLead[]> {
  const supabase = await createClient()
  const leads = supabase.from("leads").select(TEAM_LEAD_SELECT)
  const { data, error } = await (
    tab === "demo_sent"
      ? // Not by status: a No answer after a demo keeps the follow-up open.
        leads.not("follow_up_at", "is", null).order("demo_sent_at")
      : leads.eq("status", tab).order("status_changed_at")
  )
    .order("id")
    .limit(QUEUE_LIMIT)
  if (error) throw new Error(`listQueue: ${error.message}`)
  return data.map(toTeamLead)
}

/** How many leads each tab has. */
export async function getQueueCounts(): Promise<Record<QueueTab, number>> {
  const supabase = await createClient()
  const leads = () => supabase.from("leads").select("id", { count: "exact", head: true })
  const [demoAwaiting, pendingPayment, demoSent] = await Promise.all([
    leads().eq("status", "demo_awaiting"),
    leads().eq("status", "pending_payment"),
    leads().not("follow_up_at", "is", null),
  ])
  const error = demoAwaiting.error ?? pendingPayment.error ?? demoSent.error
  if (error) throw new Error(`getQueueCounts: ${error.message}`)
  return {
    demo_awaiting: demoAwaiting.count ?? 0,
    pending_payment: pendingPayment.count ?? 0,
    demo_sent: demoSent.count ?? 0,
  }
}

/** PostgREST returns at most 1,000 rows per request. */
const READ_PAGE_SIZE = 1000

/**
 * Every open follow-up in the team, or one person's (PRD §9.3). Not by status:
 * a No answer after a demo keeps the follow-up open. In no useful order:
 * `followUpGroups` sorts them.
 */
export async function listFollowUps(ownerId?: string): Promise<TeamLead[]> {
  const supabase = await createClient()
  const out: TeamLead[] = []
  for (;;) {
    let query = supabase.from("leads").select(TEAM_LEAD_SELECT).not("follow_up_at", "is", null)
    if (ownerId) query = query.eq("owner_id", ownerId)
    // After the last id, not by offset: a follow-up closed between two requests
    // would move the rest up, and one of them would be skipped.
    const last = out.at(-1)
    if (last) query = query.gt("id", last.id)
    const { data, error } = await query.order("id").limit(READ_PAGE_SIZE)
    if (error) throw new Error(`listFollowUps: ${error.message}`)
    out.push(...data.map(toTeamLead))
    if (data.length < READ_PAGE_SIZE) return out
  }
}

/**
 * Demo awaiting and Pending payment together, for the sidebar. Null if it
 * couldn't be read: every page has the sidebar, so it mustn't fail with it.
 */
export async function getWaitingCount(): Promise<number | null> {
  const supabase = await createClient()
  const { count, error } = await supabase
    .from("leads")
    .select("id", { count: "exact", head: true })
    .in("status", WAITING_STATUSES)
  if (error) {
    console.error("[getWaitingCount]", error.code)
    return null
  }
  return count
}

type StatsRow = Database["public"]["Functions"]["admin_user_stats"]["Returns"][number]

/**
 * A user on the Users pages (PRD §9.1). Dials, positive answers, sales, earned
 * commission and Lost are one month's; paid and owed are all-time; follow-ups
 * are the ones due or overdue now.
 */
export type UserStats = Omit<StatsRow, "deactivated_at" | "lost_reasons"> & {
  deactivated_at: string | null
  lost_reasons: LostReasonCounts
}

async function readUserStats(month: string, userId?: string): Promise<UserStats[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("admin_user_stats", {
    p_month: firstDay(month),
    ...(userId && { p_user: userId }),
  })
  if (error) throw new Error(`readUserStats: ${error.message}`)
  // The function builds `lost_reasons` itself, so its keys are known.
  return data.map((row) => ({ ...row, lost_reasons: row.lost_reasons as LostReasonCounts }))
}

/** Everyone who finished onboarding: active users first, then by username. */
export async function listUserStats(month: string): Promise<UserStats[]> {
  return readUserStats(month)
}

/** One user, or null if there is none with this id. */
export async function getUserStats(month: string, userId: string): Promise<UserStats | null> {
  return (await readUserStats(month, userId))[0] ?? null
}

/** What deactivating a user affects, or null for an unknown id or an admin. */
export async function getDeactivationPreview(userId: string): Promise<DeactivationPreview | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("deactivation_preview", { p_user: userId })
  if (error) {
    if (error.code === "P0002" || error.code === "22023") return null
    throw new Error(`getDeactivationPreview: ${error.message}`)
  }
  // The function builds the object itself, so its keys are known.
  return data as DeactivationPreview
}

/**
 * The months the Users pages offer, newest first: from the team's first call or
 * sale to the current month, and always the one on screen.
 */
export async function listStatsMonths(
  shown: string,
  today: string,
  timezone: string,
): Promise<string[]> {
  const supabase = await createClient()
  const [firstSale, { data: firstCall, error }] = await Promise.all([
    getFirstSaleDay(),
    supabase
      .from("status_changes")
      .select("created_at")
      .eq("is_dial", true)
      .order("created_at")
      .limit(1)
      .maybeSingle(),
  ])
  if (error) throw new Error(`listStatsMonths: ${error.message}`)

  const months = [shown]
  if (firstSale) months.push(monthOf(firstSale))
  if (firstCall) months.push(monthOf(todayIn(new Date(firstCall.created_at), timezone)))
  return monthsSince(months.sort()[0], today)
}
