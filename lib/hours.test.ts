import { describe, expect, it } from "vitest"

import { parseWorkingHours, type WorkingHours } from "./hours"

const week = (overrides: Partial<WorkingHours>): WorkingHours => ({
  mon: [],
  tue: [],
  wed: [],
  thu: [],
  fri: [],
  sat: [],
  sun: [],
  ...overrides,
})

const outscraper = (days: Record<string, string[]>) => JSON.stringify(days)

describe("parseWorkingHours: Outscraper JSON", () => {
  it("parses simple AM/PM ranges and Closed", () => {
    expect(
      parseWorkingHours(
        outscraper({
          Monday: ["9AM-5PM"],
          Tuesday: ["8:30AM-4:30PM"],
          Wednesday: ["7:30AM-1:30PM"],
          Thursday: ["8AM-12PM"],
          Friday: ["10AM-8PM"],
          Saturday: ["9AM-1PM"],
          Sunday: ["Closed"],
        }),
      ),
    ).toEqual(
      week({
        mon: [["09:00", "17:00"]],
        tue: [["08:30", "16:30"]],
        wed: [["07:30", "13:30"]],
        thu: [["08:00", "12:00"]],
        fri: [["10:00", "20:00"]],
        sat: [["09:00", "13:00"]],
      }),
    )
  })

  it("the start inherits the end's meridiem (4-8PM)", () => {
    expect(
      parseWorkingHours(outscraper({ Monday: ["4-8PM"], Saturday: ["8AM-12PM"] })),
    ).toEqual(week({ mon: [["16:00", "20:00"]], sat: [["08:00", "12:00"]] }))
  })

  it("doesn't let an inherited meridiem start after the end (11-1PM)", () => {
    expect(parseWorkingHours(outscraper({ Monday: ["11-1PM"] }))).toEqual(
      week({ mon: [["11:00", "13:00"]] }),
    )
  })

  it("Open 24 hours → 00:00–24:00", () => {
    expect(
      parseWorkingHours(outscraper({ Monday: ["Open 24 hours"], Sunday: ["Closed"] })),
    ).toEqual(week({ mon: [["00:00", "24:00"]] }))
  })

  it("handles 12AM/12PM and midnight as the end", () => {
    expect(
      parseWorkingHours(
        outscraper({ Monday: ["12PM-12AM"], Tuesday: ["12AM-6AM"] }),
      ),
    ).toEqual(week({ mon: [["12:00", "24:00"]], tue: [["00:00", "06:00"]] }))
  })

  it("keeps an overnight range as start > end", () => {
    expect(parseWorkingHours(outscraper({ Friday: ["8PM-2AM"] }))).toEqual(
      week({ fri: [["20:00", "02:00"]] }),
    )
  })

  it("handles several ranges per day, sorted", () => {
    expect(
      parseWorkingHours(outscraper({ Monday: ["4-8PM", "9AM-1PM"] })),
    ).toEqual(
      week({
        mon: [
          ["09:00", "13:00"],
          ["16:00", "20:00"],
        ],
      }),
    )
    expect(parseWorkingHours(outscraper({ Monday: ["9AM-1PM,4-8PM"] }))).toEqual(
      week({
        mon: [
          ["09:00", "13:00"],
          ["16:00", "20:00"],
        ],
      }),
    )
  })

  it("accepts spaces, en dashes and 24-hour times", () => {
    expect(
      parseWorkingHours(
        outscraper({ Monday: ["9 AM – 5 PM"], Tuesday: ["9 AM–5 PM"], Wednesday: ["09:00-17:00"] }),
      ),
    ).toEqual(
      week({
        mon: [["09:00", "17:00"]],
        tue: [["09:00", "17:00"]],
        wed: [["09:00", "17:00"]],
      }),
    )
  })
})

describe("parseWorkingHours: fallbacks and other input", () => {
  it("falls back to the csv-compatible column", () => {
    expect(
      parseWorkingHours(
        "",
        "Monday,4,8PM|Tuesday,12:00 AM,12:00 AM|Saturday,8AM,12PM",
      ),
    ).toEqual(
      week({
        mon: [["16:00", "20:00"]],
        tue: [["00:00", "24:00"]],
        sat: [["08:00", "12:00"]],
      }),
    )
  })

  it("csv-compatible with two ranges in a day", () => {
    expect(parseWorkingHours(null, "Monday,9AM,1PM,4PM,8PM")).toEqual(
      week({
        mon: [
          ["09:00", "13:00"],
          ["16:00", "20:00"],
        ],
      }),
    )
  })

  it("falls back when the JSON can't be read", () => {
    expect(parseWorkingHours("{broken", "Monday,9AM,5PM")).toEqual(
      week({ mon: [["09:00", "17:00"]] }),
    )
  })

  it("accepts the app's own normalized JSON (re-import of an export)", () => {
    const hours = week({ mon: [["09:00", "17:00"]], sat: [["00:00", "24:00"]] })
    expect(parseWorkingHours(JSON.stringify(hours))).toEqual(hours)
  })

  it("unknown input → null", () => {
    expect(parseWorkingHours()).toBeNull()
    expect(parseWorkingHours("", "")).toBeNull()
    expect(parseWorkingHours("[]")).toBeNull()
    expect(parseWorkingHours("{}")).toBeNull()
    expect(parseWorkingHours(outscraper({ Funday: ["9AM-5PM"] }))).toBeNull()
    expect(parseWorkingHours(outscraper({ Monday: ["by appointment"] }))).toBeNull()
    expect(parseWorkingHours(outscraper({ Monday: ["13PM-5PM"] }))).toBeNull()
    expect(parseWorkingHours(null, "Monday,9AM")).toBeNull()
    expect(parseWorkingHours('{"mon": [["25:00", "26:00"]]}')).toBeNull()
  })
})
