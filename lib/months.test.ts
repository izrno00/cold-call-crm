import { describe, expect, it } from "vitest"

import { ALL_TIME, firstDay, lastDay, monthLabel, monthOf, monthsSince, parseMonth } from "./months"

const TODAY = "2026-12-13"

describe("parseMonth", () => {
  it("reads a month and all time", () => {
    expect(parseMonth("2026-11", TODAY)).toBe("2026-11")
    expect(parseMonth(["2025-01", "2026-11"], TODAY)).toBe("2025-01")
    expect(parseMonth("all", TODAY)).toBe(ALL_TIME)
  })

  it("is the current month when missing, broken or not started", () => {
    for (const value of [undefined, null, "", "2026-13", "2026-1", "December", "2027-01", "1999-12"]) {
      expect(parseMonth(value, TODAY)).toBe("2026-12")
    }
  })
})

describe("monthLabel", () => {
  it("names the month", () => {
    expect(monthLabel("2026-12")).toBe("December 2026")
    expect(monthLabel("2026-01")).toBe("January 2026")
    expect(monthLabel(ALL_TIME)).toBe("All time")
  })
})

describe("firstDay and lastDay", () => {
  it("know how long a month is", () => {
    expect(firstDay("2026-12")).toBe("2026-12-01")
    expect(lastDay("2026-12")).toBe("2026-12-31")
    expect(lastDay("2026-04")).toBe("2026-04-30")
    expect(lastDay("2026-02")).toBe("2026-02-28")
    expect(lastDay("2028-02")).toBe("2028-02-29")
  })
})

describe("monthsSince", () => {
  it("lists the months newest first, over a new year", () => {
    expect(monthsSince("2025-11", "2026-02-01")).toEqual(["2026-02", "2026-01", "2025-12", "2025-11"])
  })

  it("always has the current month", () => {
    expect(monthsSince(monthOf(TODAY), TODAY)).toEqual(["2026-12"])
    expect(monthsSince("2027-05", TODAY)).toEqual(["2026-12"])
  })

  it("stops at the first possible month", () => {
    expect(monthsSince("0001-01", "2000-03-01")).toEqual(["2000-03", "2000-02", "2000-01"])
  })
})
