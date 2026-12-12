import { describe, expect, it } from "vitest"

import { formatDateTime, formatDay } from "./format-date"

describe("formatDateTime", () => {
  it("shows the time in the given timezone", () => {
    // 13:30 UTC is 14:30 in Zagreb in winter.
    const text = formatDateTime("2026-12-14T13:30:00Z", "Europe/Zagreb")
    expect(text).toContain("14:30")
    expect(text).toContain("14 Dec")
  })

  it("moves to the next day across midnight", () => {
    const zagreb = formatDateTime("2026-12-14T23:30:00Z", "Europe/Zagreb")
    expect(zagreb).toContain("15 Dec")
    expect(zagreb).toContain("00:30")
    expect(formatDateTime("2026-12-14T23:30:00Z", "UTC")).toContain("14 Dec")
  })
})

describe("formatDay", () => {
  it("shows the day with the year", () => {
    expect(formatDay("2026-12-14T13:30:00Z", "Europe/Zagreb")).toContain("14 Dec 2026")
  })
})
