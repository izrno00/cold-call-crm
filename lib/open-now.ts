import { TZDate } from "@date-fns/tz"

import { WEEKDAYS, type WorkingHours } from "./hours"
import { toLocalDateTime } from "./time"
import { DEFAULT_TIMEZONE } from "./timezones"

/** Every lead is in Croatia for now (PRD §7.3). */
export const LEAD_TIMEZONE = DEFAULT_TIMEZONE

/** `opensAt` is a clock time later today, e.g. `09:00`. */
export type OpenState =
  | { state: "open" }
  | { state: "opens"; opensAt: string }
  | { state: "closed" }

/**
 * Whether a business is open at `now`. It compares the local clock with the
 * hours as written, so daylight-saving days need nothing special. An end at or
 * before the start runs past midnight into the next day.
 */
export function openState(
  hours: WorkingHours,
  now: Date,
  timeZone: string = LEAD_TIMEZONE,
): OpenState {
  const { time } = toLocalDateTime(now, timeZone)
  // `getDay()` starts on Sunday, WEEKDAYS on Monday.
  const today = (new TZDate(now.getTime(), timeZone).getDay() + 6) % 7
  const ranges = hours[WEEKDAYS[today]]
  const yesterday = hours[WEEKDAYS[(today + 6) % 7]]

  // `HH:MM` strings sort like the times they stand for, `24:00` included.
  const open =
    ranges.some(([start, end]) => time >= start && (time < end || end <= start)) ||
    yesterday.some(([start, end]) => end <= start && time < end)
  if (open) return { state: "open" }

  const [opensAt] = ranges
    .map(([start]) => start)
    .filter((start) => start > time)
    .sort()
  return opensAt ? { state: "opens", opensAt } : { state: "closed" }
}

/** "Open", "Opens 9:00" or "Closed". */
export function openLabel(open: OpenState): string {
  switch (open.state) {
    case "open":
      return "Open"
    case "opens":
      return `Opens ${open.opensAt.replace(/^0/, "")}`
    case "closed":
      return "Closed"
  }
}
