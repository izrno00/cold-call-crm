import { describe, expect, it } from "vitest"

import { storedWorkingHours, type TimeRange, type Weekday, type WorkingHours } from "./hours"
import { openLabel, openState } from "./open-now"

function week(days: Partial<Record<Weekday, TimeRange[]>>): WorkingHours {
  return { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [], ...days }
}
const label = (hours: WorkingHours, iso: string) => openLabel(openState(hours, new Date(iso)))

// 2026-12-14 is a Monday. Zagreb is UTC+1 in winter.
describe("openState", () => {
  const shop = week({ mon: [["09:00", "17:00"]] })

  it("is open from the opening time until just before the closing time", () => {
    expect(label(shop, "2026-12-14T08:00:00Z")).toBe("Open")
    expect(label(shop, "2026-12-14T15:59:59Z")).toBe("Open")
    expect(label(shop, "2026-12-14T16:00:00Z")).toBe("Closed")
  })

  it("shows the opening time only when it is later today", () => {
    expect(label(shop, "2026-12-14T07:59:00Z")).toBe("Opens 9:00")
    // Sunday evening: opens tomorrow.
    expect(label(shop, "2026-12-13T20:00:00Z")).toBe("Closed")
  })

  it("uses the day in Zagreb, not the UTC day", () => {
    // Sunday 23:30 UTC is Monday 00:30.
    expect(label(shop, "2026-12-13T23:30:00Z")).toBe("Opens 9:00")
  })

  it("handles split shifts, in any order", () => {
    const split = week({ mon: [["16:00", "20:00"], ["08:30", "12:00"]] })
    expect(label(split, "2026-12-14T06:00:00Z")).toBe("Opens 8:30")
    expect(label(split, "2026-12-14T08:00:00Z")).toBe("Open")
    expect(label(split, "2026-12-14T12:00:00Z")).toBe("Opens 16:00")
    expect(label(split, "2026-12-14T16:00:00Z")).toBe("Open")
    expect(label(split, "2026-12-14T19:00:00Z")).toBe("Closed")
  })

  it("is open all day for 24 hours", () => {
    const always = week({ mon: [["00:00", "24:00"]] })
    expect(label(always, "2026-12-13T23:00:00Z")).toBe("Open")
    expect(label(always, "2026-12-14T22:59:59Z")).toBe("Open")
    expect(label(always, "2026-12-14T23:00:00Z")).toBe("Closed")
  })

  it("carries a range past midnight into the next day", () => {
    const bar = week({ sun: [["20:00", "02:00"]] })
    expect(label(bar, "2026-12-13T18:00:00Z")).toBe("Opens 20:00")
    expect(label(bar, "2026-12-13T22:00:00Z")).toBe("Open")
    expect(label(bar, "2026-12-14T00:59:00Z")).toBe("Open") // Monday 01:59
    expect(label(bar, "2026-12-14T01:00:00Z")).toBe("Closed") // Monday 02:00
    // Sunday 01:00 belongs to Saturday, which is closed.
    expect(label(bar, "2026-12-13T00:00:00Z")).toBe("Opens 20:00")
  })

  it("follows the local clock on daylight-saving days", () => {
    const sunday = week({ sun: [["09:00", "13:00"]] })
    // 2027-03-28, clocks go forward: 09:00 is 07:00 UTC, not 08:00.
    expect(label(sunday, "2027-03-28T06:59:00Z")).toBe("Opens 9:00")
    expect(label(sunday, "2027-03-28T07:00:00Z")).toBe("Open")
    // 2027-10-31, clocks go back: 09:00 is 08:00 UTC, not 07:00.
    expect(label(sunday, "2027-10-31T07:59:00Z")).toBe("Opens 9:00")
    expect(label(sunday, "2027-10-31T08:00:00Z")).toBe("Open")
  })

  it("can use another timezone", () => {
    expect(openState(shop, new Date("2026-12-14T14:00:00Z"), "America/New_York")).toEqual({
      state: "open",
    })
  })
})

describe("storedWorkingHours", () => {
  it("reads the stored JSON and fills in missing days as closed", () => {
    expect(storedWorkingHours({ mon: [["09:00", "17:00"]] })).toEqual(
      week({ mon: [["09:00", "17:00"]] }),
    )
  })

  it("is null for unknown or broken hours", () => {
    for (const value of [null, undefined, {}, [], "Mon 9-5", { mon: [["9", "17:00"]] }]) {
      expect(storedWorkingHours(value)).toBeNull()
    }
  })
})
