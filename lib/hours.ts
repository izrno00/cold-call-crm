export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const

export type Weekday = (typeof WEEKDAYS)[number]

/** `["09:00", "17:00"]`. `"24:00"` ends a day; an end before the start runs past midnight. */
export type TimeRange = [string, string]

/** Stored in `leads.working_hours`. A closed day is `[]`. */
export type WorkingHours = Record<Weekday, TimeRange[]>

type Meridiem = "AM" | "PM"

const HHMM = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/

function emptyWeek(): WorkingHours {
  return { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] }
}

/** `Monday`, `mon`, `MONDAY` → `mon`. */
function toWeekday(name: string): Weekday | null {
  const key = name.trim().toLowerCase().slice(0, 3)
  return (WEEKDAYS as readonly string[]).includes(key) ? (key as Weekday) : null
}

function formatMinutes(total: number): string {
  const h = Math.floor(total / 60)
  const m = total % 60
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
}

type ParsedTime = { hour: number; minute: number; meridiem: Meridiem | null }

function parseTimeToken(token: string): ParsedTime | null {
  const match = /^(\d{1,2})(?::(\d{2}))?(AM|PM)?$/.exec(token)
  if (!match) return null
  const hour = Number(match[1])
  const minute = match[2] ? Number(match[2]) : 0
  if (minute > 59) return null
  return { hour, minute, meridiem: (match[3] as Meridiem | undefined) ?? null }
}

/** Minutes after midnight, or null if the time is out of range. */
function toMinutes(t: ParsedTime, meridiem: Meridiem | null): number | null {
  if (meridiem) {
    if (t.hour < 1 || t.hour > 12) return null
    const hour = (t.hour % 12) + (meridiem === "PM" ? 12 : 0)
    return hour * 60 + t.minute
  }
  if (t.hour > 24 || (t.hour === 24 && t.minute > 0)) return null
  return t.hour * 60 + t.minute
}

type DayValue = TimeRange | "closed"

/**
 * One range as Google writes it: `9AM-5PM`, `8:30AM-4:30PM`, `4-8PM` (the
 * start inherits the end's meridiem), `12:00 AM-12:00 AM`, `09:00–17:00`,
 * `Open 24 hours`, `Closed`.
 */
function parseRange(input: string): DayValue | null {
  const text = input.replace(/\s+/g, "").replace(/[–—]/g, "-").toUpperCase()
  if (text === "CLOSED") return "closed"
  if (text === "OPEN24HOURS" || text === "24HOURS") return ["00:00", "24:00"]

  const parts = text.split("-")
  if (parts.length !== 2) return null
  const start = parseTimeToken(parts[0])
  const end = parseTimeToken(parts[1])
  if (!start || !end) return null

  const endMinutes = toMinutes(end, end.meridiem ?? start.meridiem)
  if (endMinutes === null) return null

  let startMinutes: number | null
  if (!start.meridiem && end.meridiem) {
    // `4-8PM` → 16:00; `11-1PM` → 11:00 (inheriting PM would start after the end).
    startMinutes = toMinutes(start, end.meridiem)
    if (startMinutes !== null && startMinutes > endMinutes) {
      startMinutes = toMinutes(start, end.meridiem === "PM" ? "AM" : "PM")
    }
  } else {
    startMinutes = toMinutes(start, start.meridiem)
  }
  if (startMinutes === null) return null

  // Midnight as an end time closes the day.
  const closing = endMinutes === 0 ? 24 * 60 : endMinutes
  return [formatMinutes(startMinutes), formatMinutes(closing)]
}

/** A day's list of range strings → ranges sorted by start, `[]` if closed. */
function parseDay(values: string[]): TimeRange[] | null {
  const ranges: TimeRange[] = []
  for (const value of values.flatMap((v) => v.split(","))) {
    if (!value.trim()) continue
    const parsed = parseRange(value)
    if (parsed === null) return null
    if (parsed === "closed") return []
    ranges.push(parsed)
  }
  return ranges.sort((a, b) => a[0].localeCompare(b[0]))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** The app's own shape: `{ "mon": [["09:00","17:00"]], … }`. */
function fromNormalized(obj: Record<string, unknown>): WorkingHours | null {
  const keys = Object.keys(obj)
  if (keys.length === 0) return null
  const week = emptyWeek()
  for (const key of keys) {
    if (!(WEEKDAYS as readonly string[]).includes(key)) return null
    const ranges = obj[key]
    if (!Array.isArray(ranges)) return null
    for (const range of ranges) {
      if (
        !Array.isArray(range) ||
        range.length !== 2 ||
        !range.every((t) => typeof t === "string" && HHMM.test(t))
      ) {
        return null
      }
      week[key as Weekday].push([range[0], range[1]])
    }
  }
  return week
}

/** The stored `leads.working_hours` (JSON from the database), or null if unknown. */
export function storedWorkingHours(value: unknown): WorkingHours | null {
  return isRecord(value) ? fromNormalized(value) : null
}

/** Outscraper's `{"Monday": ["9AM-5PM"], …, "Sunday": ["Closed"]}`. */
function fromOutscraperJson(obj: Record<string, unknown>): WorkingHours | null {
  const keys = Object.keys(obj)
  if (keys.length === 0) return null
  const week = emptyWeek()
  for (const key of keys) {
    const day = toWeekday(key)
    if (!day) return null
    const value = obj[key]
    const values =
      typeof value === "string"
        ? [value]
        : Array.isArray(value) && value.every((v) => typeof v === "string")
          ? (value as string[])
          : null
    if (!values) return null
    const ranges = parseDay(values)
    if (!ranges) return null
    week[day] = ranges
  }
  return week
}

/**
 * Outscraper's `working_hours_csv_compatible`:
 * `Monday,9AM,5PM|Tuesday,12:00 AM,12:00 AM|…`. Closed days are left out.
 */
function fromCsvCompatible(text: string): WorkingHours | null {
  const week = emptyWeek()
  let found = false
  for (const entry of text.split("|")) {
    if (!entry.trim()) continue
    const [name, ...times] = entry.split(",")
    const day = toWeekday(name)
    if (!day || times.length === 0 || times.length % 2 !== 0) return null
    const values: string[] = []
    for (let i = 0; i < times.length; i += 2) {
      values.push(`${times[i]}-${times[i + 1]}`)
    }
    const ranges = parseDay(values)
    if (!ranges) return null
    week[day] = [...week[day], ...ranges].sort((a, b) => a[0].localeCompare(b[0]))
    found = true
  }
  return found ? week : null
}

/**
 * Parses working hours from the CSV (`working_hours` JSON, then the
 * `working_hours_csv_compatible` fallback). Also accepts the app's own
 * normalized JSON, so exported files re-import. Unknown input → `null`.
 * Open now / next opening is in `open-now.ts`.
 */
export function parseWorkingHours(
  json?: string | null,
  csvCompatible?: string | null,
): WorkingHours | null {
  const text = json?.trim()
  if (text) {
    try {
      const parsed: unknown = JSON.parse(text)
      if (isRecord(parsed)) {
        const week = fromNormalized(parsed) ?? fromOutscraperJson(parsed)
        if (week) return week
      }
    } catch {
      // fall through to the CSV-compatible column
    }
  }
  const fallback = csvCompatible?.trim()
  return fallback ? fromCsvCompatible(fallback) : null
}
