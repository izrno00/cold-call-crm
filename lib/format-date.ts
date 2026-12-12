/** Date and time for a person's timezone. `timeZone` is an IANA name. */

const dateTimeFormats = new Map<string, Intl.DateTimeFormat>()
const dateFormats = new Map<string, Intl.DateTimeFormat>()

function dateTimeFormat(timeZone: string) {
  let format = dateTimeFormats.get(timeZone)
  if (!format) {
    format = new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone,
    })
    dateTimeFormats.set(timeZone, format)
  }
  return format
}

function dateFormat(timeZone: string) {
  let format = dateFormats.get(timeZone)
  if (!format) {
    format = new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone,
    })
    dateFormats.set(timeZone, format)
  }
  return format
}

/** "Mon 14 Dec, 14:30" */
export function formatDateTime(iso: string, timeZone: string): string {
  return dateTimeFormat(timeZone).format(new Date(iso))
}

/** "Mon, 14 Dec 2026" */
export function formatDay(iso: string, timeZone: string): string {
  return dateFormat(timeZone).format(new Date(iso))
}
