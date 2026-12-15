import type { LeadStatus } from "../status"
import { addCalendarDays, todayIn, toLocalDateTime } from "../time"

type Lead = {
  status: LeadStatus
  callback_at: string | null
  follow_up_at: string | null
}

export type Reminder = {
  /** "today" is a callback later today, "due" a follow-up to call now. */
  state: "upcoming" | "today" | "due" | "overdue"
  /**
   * "Callback 14 Dec, 14:30", "Callback today 14:30", "Callback overdue",
   * "Follow-up 16 Dec", "Follow-up due" or "Follow-up overdue".
   */
  text: string
}

// Written out, not from Intl: this text is rendered on the server too, and
// browsers shorten some months differently ("Sep" / "Sept").
const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
]

/** `2026-12-04` → "4 Dec" */
function shortDay(date: string): string {
  const [, month, day] = date.split("-").map(Number)
  return `${day} ${MONTHS[month - 1]}`
}

/** "16 Dec": the day of an instant in a timezone. */
export function shortDayIn(instant: Date, timeZone: string): string {
  return shortDay(toLocalDateTime(instant, timeZone).date)
}

/** Calendar days a follow-up stays due, the due day included (PRD §4.4). */
export const FOLLOW_UP_DUE_DAYS = 3

export type FollowUpState = "upcoming" | "due" | "overdue"

/**
 * Where a follow-up stands. `followUpAt` is the start of the due day in the
 * lead owner's timezone (`set_lead_status`). From then on it is due, and three
 * calendar days later it is overdue: due on Wednesday, overdue from Saturday.
 */
export function followUpState(
  followUpAt: string,
  now: Date,
  timeZone: string,
): FollowUpState {
  const due = new Date(followUpAt)
  if (now.getTime() < due.getTime()) return "upcoming"
  const overdueFrom = addCalendarDays(
    toLocalDateTime(due, timeZone).date,
    FOLLOW_UP_DUE_DAYS,
  )
  // `2026-12-19` strings sort like the days they name.
  return todayIn(now, timeZone) < overdueFrom ? "due" : "overdue"
}

/**
 * The lead was called after its demo without an answer, so the follow-up is
 * still open although the status no longer says "Demo sent" (PRD §4.4).
 */
export function isDemoStillOpen(lead: Pick<Lead, "status" | "follow_up_at">): boolean {
  return lead.follow_up_at !== null && lead.status !== "demo_sent"
}

/**
 * The line under a lead's status badge (PRD §4.4): its callback or its
 * follow-up; a lead never has both. A callback is overdue once its time has
 * passed. Days follow the user's timezone.
 */
export function leadReminder(lead: Lead, now: Date, timeZone: string): Reminder | null {
  if (lead.follow_up_at) {
    const state = followUpState(lead.follow_up_at, now, timeZone)
    if (state !== "upcoming") return { state, text: `Follow-up ${state}` }
    return { state, text: `Follow-up ${shortDayIn(new Date(lead.follow_up_at), timeZone)}` }
  }
  if (lead.status !== "call_later" || !lead.callback_at) return null

  const callback = new Date(lead.callback_at)
  if (callback.getTime() < now.getTime()) {
    return { state: "overdue", text: "Callback overdue" }
  }
  const { date, time } = toLocalDateTime(callback, timeZone)
  if (date === toLocalDateTime(now, timeZone).date) {
    return { state: "today", text: `Callback today ${time}` }
  }
  return { state: "upcoming", text: `Callback ${shortDay(date)}, ${time}` }
}

/**
 * When a callback is or was, for a list that already says what it is: "Today
 * 14:30" or "12 Dec, 14:30", in the user's timezone.
 */
export function callbackTime(callbackAt: string, now: Date, timeZone: string): string {
  const { date, time } = toLocalDateTime(new Date(callbackAt), timeZone)
  return date === todayIn(now, timeZone) ? `Today ${time}` : `${shortDay(date)}, ${time}`
}
