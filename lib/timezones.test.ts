import { describe, expect, it } from "vitest"

import {
  DEFAULT_TIMEZONE,
  isValidTimezone,
  timezoneLabel,
  timezoneOptions,
  utcOffsetLabel,
} from "./timezones"

const WINTER = new Date("2026-01-15T12:00:00Z")
const SUMMER = new Date("2026-07-15T12:00:00Z")

describe("timezoneOptions", () => {
  const options = timezoneOptions(WINTER)

  it("puts Europe/Zagreb first", () => {
    expect(options[0].value).toBe(DEFAULT_TIMEZONE)
  })

  it("has no duplicates", () => {
    const values = options.map((o) => o.value)
    expect(new Set(values).size).toBe(values.length)
  })

  it("sorts the rest alphabetically", () => {
    const rest = options.slice(1).map((o) => o.value)
    expect(rest).toEqual([...rest].sort((a, b) => a.localeCompare(b)))
  })

  it("includes common zones", () => {
    const values = options.map((o) => o.value)
    expect(values).toContain("America/New_York")
    expect(values).toContain("Asia/Tokyo")
  })
})

describe("utcOffsetLabel", () => {
  it("follows daylight saving", () => {
    expect(utcOffsetLabel("Europe/Zagreb", WINTER)).toBe("UTC+01:00")
    expect(utcOffsetLabel("Europe/Zagreb", SUMMER)).toBe("UTC+02:00")
  })

  it("formats zero, negative and half-hour offsets", () => {
    expect(utcOffsetLabel("UTC", WINTER)).toBe("UTC+00:00")
    expect(utcOffsetLabel("America/New_York", WINTER)).toBe("UTC-05:00")
    expect(utcOffsetLabel("Asia/Kolkata", WINTER)).toBe("UTC+05:30")
  })
})

describe("timezoneLabel", () => {
  it("shows the offset and a readable name", () => {
    expect(timezoneLabel("America/New_York", WINTER)).toBe(
      "(UTC-05:00) America/New York"
    )
  })
})

describe("isValidTimezone", () => {
  it("accepts IANA names and rejects anything else", () => {
    expect(isValidTimezone("Europe/Zagreb")).toBe(true)
    expect(isValidTimezone("Mars/Olympus_Mons")).toBe(false)
    expect(isValidTimezone("")).toBe(false)
  })
})
