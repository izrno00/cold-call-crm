import { dayToDate } from "./time"

/**
 * Months as `2026-12`, for pages with a month filter. Days are plain dates
 * (`2026-12-14`), as in `lib/time.ts`; "today" comes from the user's timezone.
 */

/** A month, or every month. */
export type MonthFilter = string

export const ALL_TIME = "all"

/** The first year a sale or payment can have (a check in the database). */
const FIRST_MONTH = "2000-01"

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/

const pad = (n: number) => String(n).padStart(2, "0")

/** `2026-12-14` → `2026-12`. */
export function monthOf(day: string): string {
  return day.slice(0, 7)
}

/**
 * `?month=` as `searchParams` gives it: `2026-12` or `all`. A missing or
 * unknown value, and a month that hasn't started, is the current month.
 */
export function parseMonth(
  value: string | string[] | null | undefined,
  today: string,
): MonthFilter {
  const month = Array.isArray(value) ? value[0] : value
  const current = monthOf(today)
  if (month === ALL_TIME) return ALL_TIME
  if (!month || !MONTH.test(month) || month < FIRST_MONTH || month > current) return current
  return month
}

const monthFormat = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" })

/** "December 2026", or "All time". */
export function monthLabel(month: MonthFilter): string {
  if (month === ALL_TIME) return "All time"
  const date = dayToDate(firstDay(month))
  return date ? monthFormat.format(date) : month
}

/** The first day of a month. */
export function firstDay(month: string): string {
  return `${month}-01`
}

/** The last day of a month. */
export function lastDay(month: string): string {
  const [year, number] = month.split("-").map(Number)
  // Day 0 of the next month.
  return `${month}-${pad(new Date(Date.UTC(year, number, 0)).getUTCDate())}`
}

/**
 * Every month from `first` to the one `today` is in, newest first. Never
 * empty: the current month is always there.
 */
export function monthsSince(first: string, today: string): string[] {
  const current = monthOf(today)
  const out = [current]
  let [year, number] = current.split("-").map(Number)
  const stop = first < FIRST_MONTH ? FIRST_MONTH : first
  while (out[out.length - 1] > stop) {
    number -= 1
    if (number === 0) {
      number = 12
      year -= 1
    }
    out.push(`${year}-${pad(number)}`)
  }
  return out
}
