import { addCalendarDays } from "../time"

/**
 * One day of `dashboard_daily`. The rows are dense and in order, from the 1st
 * of last month to today. The last row is today in the viewer's timezone: the
 * browser's clock is never asked what day it is.
 */
export type DailyRow = {
  /** `2026-12-14` */
  day: string
  dials: number
  positives: number
  sales: number
}

export type Metric = "dials" | "positives" | "sales"
export type Period = "month" | "week"

export type PeriodTotals = {
  /** This month or week so far, today included. */
  current: number
  /** The previous one, up to the same day of it. */
  previousSameDay: number
}

/** The first day of the month or week (weeks start on Monday) `day` is in. */
function periodStart(day: string, period: Period): string {
  if (period === "month") return `${day.slice(0, 7)}-01`
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay() // 0 is Sunday
  return addCalendarDays(day, -((weekday + 6) % 7))
}

/** The first day of the month or week after the one that starts on `start`. */
function nextPeriodStart(start: string, period: Period): string {
  // 31 days after the 1st is always in the next month.
  return periodStart(addCalendarDays(start, period === "month" ? 31 : 7), period)
}

/** The days both periods run over. `today` is the last day of the current one so far. */
function periodDays(days: readonly DailyRow[], today: string, period: Period) {
  const start = periodStart(today, period)
  const previousEnd = addCalendarDays(start, -1)
  const previousStart = periodStart(previousEnd, period)
  // How many days into the period today is; the same step from the previous start.
  const daysIn = days.filter((row) => row.day > start).length
  const sameDay = addCalendarDays(previousStart, daysIn)
  return {
    start,
    previousStart,
    previousEnd,
    /** The day of the previous period today is compared with: its last day if it was shorter. */
    previousSameDay: sameDay < previousEnd ? sameDay : previousEnd,
  }
}

/** Adds up a metric over the days from `from` to `to`, both included. */
function sumDays(days: readonly DailyRow[], metric: Metric, from: string, to: string): number {
  // Days written as `2026-12-14` sort like text.
  return days.reduce((sum, row) => (row.day >= from && row.day <= to ? sum + row[metric] : sum), 0)
}

/**
 * This period so far, against the previous one up to the same position: the
 * 13th with the 13th, Wednesday with Wednesday. A previous month that was
 * shorter (31 March) counts in full.
 */
export function periodTotals(
  days: readonly DailyRow[],
  metric: Metric,
  period: Period,
): PeriodTotals {
  const today = days.at(-1)?.day
  if (!today) return { current: 0, previousSameDay: 0 }

  const { start, previousStart, previousSameDay } = periodDays(days, today, period)
  return {
    current: sumDays(days, metric, start, today),
    previousSameDay: sumDays(days, metric, previousStart, previousSameDay),
  }
}

/** One day of the graph: running totals, or null where a line has no value. */
export type ChartPoint = {
  /** "1" to "31", or "Mon" to "Sun". */
  label: string
  /** This period's total; null after today. */
  current: number | null
  /** The previous period's total, up to the day today is compared with. */
  previous: number | null
  /** The rest of the previous period. It starts on that same day, so the two lines meet. */
  previousRest: number | null
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

/**
 * The graph's points, one per day of the period. A month runs to the end of
 * the longer of the two; each line stops at its own last day.
 */
export function chartPoints(
  days: readonly DailyRow[],
  metric: Metric,
  period: Period,
): ChartPoint[] {
  const today = days.at(-1)?.day
  if (!today) return []

  const { start, previousStart, previousEnd, previousSameDay } = periodDays(days, today, period)
  const end = addCalendarDays(nextPeriodStart(start, period), -1)
  const values = new Map(days.map((row) => [row.day, row[metric]]))
  const hasRest = previousSameDay < previousEnd

  const points: ChartPoint[] = []
  let current = 0
  let previous = 0
  for (let index = 0; ; index++) {
    const day = addCalendarDays(start, index)
    const previousDay = addCalendarDays(previousStart, index)
    if (day > end && previousDay > previousEnd) return points

    current += values.get(day) ?? 0
    // Past its end, `previousDay` is already in the current period.
    if (previousDay <= previousEnd) previous += values.get(previousDay) ?? 0
    points.push({
      label: period === "month" ? String(index + 1) : WEEKDAYS[index],
      current: day <= today ? current : null,
      previous: previousDay <= previousSameDay ? previous : null,
      previousRest:
        hasRest && previousDay >= previousSameDay && previousDay <= previousEnd ? previous : null,
    })
  }
}

/** "12 more than by this day last month", "The same as by this day last week". */
export function comparisonText(totals: PeriodTotals, period: Period): string {
  const difference = totals.current - totals.previousSameDay
  const then = `by this day last ${period}`
  if (difference === 0) return `The same as ${then}`
  return `${Math.abs(difference)} ${difference > 0 ? "more" : "fewer"} than ${then}`
}

const COUNT_LABEL: Record<Metric, readonly [one: string, many: string]> = {
  dials: ["dial", "dials"],
  positives: ["positive answer", "positive answers"],
  sales: ["sale", "sales"],
}

/** "1 dial", "84 dials", "0 sales". */
export function countText(count: number, metric: Metric): string {
  const [one, many] = COUNT_LABEL[metric]
  return `${count} ${count === 1 ? one : many}`
}
