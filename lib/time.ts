import { TZDate } from "@date-fns/tz"
import { addDays, startOfDay } from "date-fns"

/**
 * Time in a person's timezone (`timeZone` is an IANA name). Instants are
 * plain `Date`s (UTC); calendar days and clock times are strings, so a value
 * can be put in a form and means the same thing on every machine.
 *
 * Daylight saving: a clock time that doesn't exist (02:30 when the clocks go
 * forward) moves to the same minute after the gap, and one that happens twice
 * (02:30 when they go back) is the first one.
 */

/** A calendar day (`2026-12-14`) and a clock time (`14:30`), in some timezone. */
export type LocalDateTime = { date: string; time: string }

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/

const pad = (n: number) => String(n).padStart(2, "0")

/** `2026-12-14` as year, month (1-12) and day, or null if it isn't a real day. */
function parseDate(date: string): [number, number, number] | null {
  const match = DATE.exec(date)
  if (!match) return null
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const check = new Date(Date.UTC(year, month - 1, day))
  const real =
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  return real ? [year, month, day] : null
}

/** The instant the calendar day containing `instant` starts. */
export function startOfDayIn(instant: Date, timeZone: string): Date {
  return new Date(startOfDay(new TZDate(instant.getTime(), timeZone)).getTime())
}

/**
 * `days` calendar days later, at the same clock time. Across a daylight-saving
 * change that is 23 or 25 hours, not 24.
 */
export function addDaysIn(instant: Date, days: number, timeZone: string): Date {
  return new Date(addDays(new TZDate(instant.getTime(), timeZone), days).getTime())
}

/** The day and clock time `instant` is at, in `timeZone`. */
export function toLocalDateTime(instant: Date, timeZone: string): LocalDateTime {
  const zoned = new TZDate(instant.getTime(), timeZone)
  return {
    date: `${zoned.getFullYear()}-${pad(zoned.getMonth() + 1)}-${pad(zoned.getDate())}`,
    time: `${pad(zoned.getHours())}:${pad(zoned.getMinutes())}`,
  }
}

/** Today's date in `timeZone`. */
export function todayIn(now: Date, timeZone: string): string {
  return toLocalDateTime(now, timeZone).date
}

/** A day and a clock time in `timeZone` as an instant; null if either is invalid. */
export function localToUtc(
  { date, time }: LocalDateTime,
  timeZone: string,
): Date | null {
  const day = parseDate(date)
  const clock = TIME.exec(time)
  if (!day || !clock) return null
  const [year, month, dayOfMonth] = day
  return new Date(
    new TZDate(year, month - 1, dayOfMonth, Number(clock[1]), Number(clock[2]), 0, 0, timeZone).getTime(),
  )
}

/** `days` later (or earlier) on the calendar. No timezone: it is only a date. */
export function addCalendarDays(date: string, days: number): string {
  const day = parseDate(date)
  if (!day) return date
  const moved = new Date(Date.UTC(day[0], day[1] - 1, day[2] + days))
  return `${moved.getUTCFullYear()}-${pad(moved.getUTCMonth() + 1)}-${pad(moved.getUTCDate())}`
}

/**
 * Rounds up to a multiple of `minutes` (an instant already on one stays).
 * Every timezone's offset is a multiple of 15 minutes, so for 5 and 15 this is
 * the same in UTC and on the local clock.
 */
export function ceilToMinutes(instant: Date, minutes: number): Date {
  const step = minutes * 60_000
  return new Date(Math.ceil(instant.getTime() / step) * step)
}

/**
 * Where the time field of the Call later pop-up starts: now rounded up to 15
 * minutes, and at least a minute ahead, so it is still in the future when the
 * form is sent.
 */
export function defaultCallbackTime(now: Date, timeZone: string): string {
  return toLocalDateTime(ceilToMinutes(new Date(now.getTime() + 60_000), 15), timeZone).time
}

export type QuickPickId = "in_1_hour" | "tomorrow" | "in_2_days" | "next_week"

export const QUICK_PICKS: readonly { id: QuickPickId; label: string }[] = [
  { id: "in_1_hour", label: "In 1 hour" },
  { id: "tomorrow", label: "Tomorrow" },
  { id: "in_2_days", label: "In 2 days" },
  { id: "next_week", label: "Next week" },
]

const PICK_DAYS = { tomorrow: 1, in_2_days: 2, next_week: 7 } as const

/**
 * What a quick pick puts in the date and time fields. "In 1 hour" is an hour
 * from now, rounded up to 5 minutes. The others change the day only and keep
 * the time in the field (`currentTime`), or the default if it isn't valid.
 */
export function quickPick(
  id: QuickPickId,
  now: Date,
  timeZone: string,
  currentTime: string,
): LocalDateTime {
  if (id === "in_1_hour") {
    return toLocalDateTime(ceilToMinutes(new Date(now.getTime() + 3_600_000), 5), timeZone)
  }
  return {
    date: addCalendarDays(todayIn(now, timeZone), PICK_DAYS[id]),
    time: TIME.test(currentTime) ? currentTime : defaultCallbackTime(now, timeZone),
  }
}

/** True unless the day and time are valid and later than `now`. */
export function isNotInFuture(
  value: LocalDateTime,
  now: Date,
  timeZone: string,
): boolean {
  const instant = localToUtc(value, timeZone)
  return instant === null || instant.getTime() <= now.getTime()
}

/**
 * A calendar day (`2026-12-14`) as a `Date` for the date picker: local noon,
 * so no timezone or daylight-saving change can move it to another day.
 * Undefined if it isn't a real day.
 */
export function dayToDate(day: string): Date | undefined {
  const parts = parseDate(day)
  return parts ? new Date(parts[0], parts[1] - 1, parts[2], 12) : undefined
}

/** The day the date picker returned (a local-time `Date`) as `2026-12-14`. */
export function dateToDay(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

const dayFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
})

/** `2026-12-14` → "Mon, 14 Dec 2026"; the text itself if it isn't a day. */
export function formatCalendarDay(day: string): string {
  const parts = parseDate(day)
  return parts ? dayFormat.format(new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]))) : day
}
