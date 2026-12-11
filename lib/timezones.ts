export const DEFAULT_TIMEZONE = "Europe/Zagreb"

export type TimezoneOption = {
  /** IANA name, stored in profiles.timezone. */
  value: string
  /** e.g. "(UTC+01:00) Europe/Zagreb" */
  label: string
}

/** All IANA timezones this runtime knows, de-duplicated. */
export function timezoneIds(): string[] {
  return [...new Set(Intl.supportedValuesOf("timeZone"))]
}

export function isValidTimezone(value: string): boolean {
  return timezoneIds().includes(value)
}

/** "UTC+01:00", "UTC−03:30" style offset of a timezone at a given moment. */
export function utcOffsetLabel(timeZone: string, at: Date): string {
  const part = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "longOffset",
  })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName")?.value
  // longOffset gives "GMT+01:00", or just "GMT" for a zero offset.
  if (!part || part === "GMT") return "UTC+00:00"
  return part.replace("GMT", "UTC")
}

export function timezoneLabel(timeZone: string, at: Date): string {
  return `(${utcOffsetLabel(timeZone, at)}) ${timeZone.replaceAll("_", " ")}`
}

/**
 * Options for the timezone picker: Europe/Zagreb first, then the rest
 * alphabetically. Offsets are for `at` (they change with daylight saving).
 */
export function timezoneOptions(at: Date): TimezoneOption[] {
  const rest = timezoneIds()
    .filter((id) => id !== DEFAULT_TIMEZONE)
    .sort((a, b) => a.localeCompare(b))
  return [DEFAULT_TIMEZONE, ...rest].map((value) => ({
    value,
    label: timezoneLabel(value, at),
  }))
}
