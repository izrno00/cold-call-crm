import { followUpState, type FollowUpState } from "../leads/reminder"

type Lead = {
  id: string
  follow_up_at: string | null
  owner: { id: string; username: string; timezone: string }
}

/** One lead with its open follow-up, and where that stands now. */
export type FollowUpRow<T> = { lead: T; followUpAt: string; state: FollowUpState }

/** One person's open follow-ups, the ones to call first on top. */
export type FollowUpGroup<T extends Lead> = {
  owner: T["owner"]
  rows: FollowUpRow<T>[]
  counts: Record<FollowUpState, number>
}

/**
 * The team's open follow-ups by owner: `userId` (the admin) first, then by
 * username. In a group they are overdue, due, upcoming, and then by due date.
 * The days are the lead owner's, not the admin's (PRD §4.4).
 */
export function followUpGroups<T extends Lead>(
  leads: readonly T[],
  now: Date,
  userId: string,
): FollowUpGroup<T>[] {
  const groups = new Map<string, FollowUpGroup<T>>()
  for (const lead of leads) {
    if (lead.follow_up_at === null) continue
    let group = groups.get(lead.owner.id)
    if (!group) {
      group = { owner: lead.owner, rows: [], counts: { overdue: 0, due: 0, upcoming: 0 } }
      groups.set(lead.owner.id, group)
    }
    const state = followUpState(lead.follow_up_at, now, lead.owner.timezone)
    group.rows.push({ lead, followUpAt: lead.follow_up_at, state })
    group.counts[state] += 1
  }
  for (const { rows } of groups.values()) {
    // In one timezone an older due day is never in an earlier state, so the
    // date alone also puts overdue before due before upcoming.
    rows.sort(
      (a, b) =>
        Date.parse(a.followUpAt) - Date.parse(b.followUpAt) || (a.lead.id < b.lead.id ? -1 : 1),
    )
  }
  return [...groups.values()].sort(
    (a, b) =>
      Number(b.owner.id === userId) - Number(a.owner.id === userId) ||
      a.owner.username.localeCompare(b.owner.username, "en"),
  )
}

/** "2 overdue · 3 due · 1 upcoming", without the zeros. */
export function followUpSummary(counts: Record<FollowUpState, number>): string {
  return (["overdue", "due", "upcoming"] as const)
    .filter((state) => counts[state] > 0)
    .map((state) => `${counts[state]} ${state}`)
    .join(" · ")
}
