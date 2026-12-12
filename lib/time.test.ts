import { describe, expect, it } from "vitest"

import {
  addCalendarDays,
  addDaysIn,
  ceilToMinutes,
  dateToDay,
  dayToDate,
  defaultCallbackTime,
  formatCalendarDay,
  isNotInFuture,
  localToUtc,
  quickPick,
  startOfDayIn,
  todayIn,
  toLocalDateTime,
} from "./time"

const ZAGREB = "Europe/Zagreb"
const iso = (d: Date | null) => d?.toISOString()
const at = (value: string) => new Date(value)

describe("startOfDayIn", () => {
  it("is local midnight, not UTC midnight", () => {
    // 23:30 UTC on the 13th is 00:30 on the 14th in Zagreb (UTC+1).
    expect(iso(startOfDayIn(at("2026-12-13T23:30:00Z"), ZAGREB))).toBe("2026-12-13T23:00:00.000Z")
    expect(iso(startOfDayIn(at("2026-12-14T12:00:00Z"), ZAGREB))).toBe("2026-12-13T23:00:00.000Z")
  })

  it("follows another timezone", () => {
    expect(iso(startOfDayIn(at("2026-12-14T12:00:00Z"), "America/New_York"))).toBe(
      "2026-12-14T05:00:00.000Z",
    )
  })

  it("handles the day the clocks go forward (23 hours long)", () => {
    // 2027-03-28: 00:00 is UTC+1, the day ends in UTC+2.
    expect(iso(startOfDayIn(at("2027-03-28T10:00:00Z"), ZAGREB))).toBe("2027-03-27T23:00:00.000Z")
    expect(iso(startOfDayIn(at("2027-03-29T10:00:00Z"), ZAGREB))).toBe("2027-03-28T22:00:00.000Z")
  })

  it("handles the day the clocks go back (25 hours long)", () => {
    // 2027-10-31: 00:00 is UTC+2, the day ends in UTC+1.
    expect(iso(startOfDayIn(at("2027-10-31T10:00:00Z"), ZAGREB))).toBe("2027-10-30T22:00:00.000Z")
    expect(iso(startOfDayIn(at("2027-11-01T10:00:00Z"), ZAGREB))).toBe("2027-10-31T23:00:00.000Z")
  })
})

describe("addDaysIn", () => {
  it("keeps the clock time", () => {
    expect(iso(addDaysIn(at("2026-12-14T13:30:00Z"), 2, ZAGREB))).toBe("2026-12-16T13:30:00.000Z")
  })

  it("keeps the clock time across the change to summer time", () => {
    // Sat 27 Mar 2027, 20:00 in Zagreb + 1 day = Sun 28 Mar, 20:00 (23 hours later).
    expect(iso(addDaysIn(at("2027-03-27T19:00:00Z"), 1, ZAGREB))).toBe("2027-03-28T18:00:00.000Z")
  })

  it("keeps the clock time across the change back to winter time", () => {
    // Sat 30 Oct 2027, 20:00 + 1 day = Sun 31 Oct, 20:00 (25 hours later).
    expect(iso(addDaysIn(at("2027-10-30T18:00:00Z"), 1, ZAGREB))).toBe("2027-10-31T19:00:00.000Z")
  })

  it("moves back with a negative number", () => {
    expect(iso(addDaysIn(at("2026-12-14T13:30:00Z"), -1, ZAGREB))).toBe("2026-12-13T13:30:00.000Z")
  })

  it("start of day + 2 days is the start of that day, over a change", () => {
    // The follow-up rule: sent Fri 26 Mar 2027, due Sun 28 Mar 00:00 local.
    const start = startOfDayIn(at("2027-03-26T12:00:00Z"), ZAGREB)
    expect(iso(addDaysIn(start, 2, ZAGREB))).toBe("2027-03-27T23:00:00.000Z")
    // Sent Fri 29 Oct 2027, due Sun 31 Oct 00:00 local (UTC+2).
    const fall = startOfDayIn(at("2027-10-29T12:00:00Z"), ZAGREB)
    expect(iso(addDaysIn(fall, 2, ZAGREB))).toBe("2027-10-30T22:00:00.000Z")
  })
})

describe("toLocalDateTime and todayIn", () => {
  it("reads the local day and clock", () => {
    expect(toLocalDateTime(at("2026-12-14T13:30:00Z"), ZAGREB)).toEqual({
      date: "2026-12-14",
      time: "14:30",
    })
  })

  it("rolls over midnight", () => {
    expect(todayIn(at("2026-12-13T23:30:00Z"), ZAGREB)).toBe("2026-12-14")
    expect(todayIn(at("2026-12-13T23:30:00Z"), "America/New_York")).toBe("2026-12-13")
  })

  it("uses summer time in summer", () => {
    expect(toLocalDateTime(at("2027-07-01T10:00:00Z"), ZAGREB).time).toBe("12:00")
  })

  it("handles a zone that is not on the hour", () => {
    expect(toLocalDateTime(at("2027-01-01T00:07:00Z"), "Asia/Kathmandu").time).toBe("05:52")
  })
})

describe("localToUtc", () => {
  it("converts winter and summer time", () => {
    expect(iso(localToUtc({ date: "2026-12-14", time: "14:30" }, ZAGREB))).toBe("2026-12-14T13:30:00.000Z")
    expect(iso(localToUtc({ date: "2027-07-01", time: "14:30" }, ZAGREB))).toBe("2027-07-01T12:30:00.000Z")
  })

  it("moves a time that doesn't exist to after the gap", () => {
    // 02:30 on 28 Mar 2027 never happens in Zagreb; the clock goes 02:00 → 03:00.
    const value = localToUtc({ date: "2027-03-28", time: "02:30" }, ZAGREB)
    expect(iso(value)).toBe("2027-03-28T01:30:00.000Z")
    expect(toLocalDateTime(value!, ZAGREB).time).toBe("03:30")
  })

  it("takes the first of a time that happens twice", () => {
    // 02:30 on 31 Oct 2027 is 00:30 UTC (summer time) and again 01:30 UTC.
    expect(iso(localToUtc({ date: "2027-10-31", time: "02:30" }, ZAGREB))).toBe("2027-10-31T00:30:00.000Z")
  })

  it("rejects what isn't a day or a time", () => {
    expect(localToUtc({ date: "2026-02-30", time: "10:00" }, ZAGREB)).toBeNull()
    expect(localToUtc({ date: "2026-2-3", time: "10:00" }, ZAGREB)).toBeNull()
    expect(localToUtc({ date: "", time: "10:00" }, ZAGREB)).toBeNull()
    expect(localToUtc({ date: "2026-12-14", time: "24:00" }, ZAGREB)).toBeNull()
    expect(localToUtc({ date: "2026-12-14", time: "9:00" }, ZAGREB)).toBeNull()
    expect(localToUtc({ date: "2026-12-14", time: "" }, ZAGREB)).toBeNull()
  })

  it("accepts a leap day only in a leap year", () => {
    expect(localToUtc({ date: "2028-02-29", time: "10:00" }, ZAGREB)).not.toBeNull()
    expect(localToUtc({ date: "2027-02-29", time: "10:00" }, ZAGREB)).toBeNull()
  })

  it("round-trips with toLocalDateTime", () => {
    const value = { date: "2026-12-31", time: "23:45" }
    expect(toLocalDateTime(localToUtc(value, ZAGREB)!, ZAGREB)).toEqual(value)
  })
})

describe("addCalendarDays", () => {
  it("moves across month and year ends", () => {
    expect(addCalendarDays("2026-12-30", 3)).toBe("2027-01-02")
    expect(addCalendarDays("2026-03-01", -1)).toBe("2026-02-28")
    expect(addCalendarDays("2028-02-28", 1)).toBe("2028-02-29")
    expect(addCalendarDays("2026-12-14", 7)).toBe("2026-12-21")
  })

  it("leaves an invalid date as it is", () => {
    expect(addCalendarDays("nope", 1)).toBe("nope")
  })
})

describe("ceilToMinutes", () => {
  it("rounds up and keeps what is already on the step", () => {
    expect(iso(ceilToMinutes(at("2026-12-14T10:07:20Z"), 5))).toBe("2026-12-14T10:10:00.000Z")
    expect(iso(ceilToMinutes(at("2026-12-14T10:10:00Z"), 5))).toBe("2026-12-14T10:10:00.000Z")
    expect(iso(ceilToMinutes(at("2026-12-14T10:10:00.001Z"), 5))).toBe("2026-12-14T10:15:00.000Z")
    expect(iso(ceilToMinutes(at("2026-12-14T10:46:00Z"), 15))).toBe("2026-12-14T11:00:00.000Z")
  })
})

describe("defaultCallbackTime", () => {
  it("is the next quarter hour on the local clock", () => {
    // 10:07 UTC = 11:07 in Zagreb.
    expect(defaultCallbackTime(at("2026-12-14T10:07:00Z"), ZAGREB)).toBe("11:15")
  })

  it("is at least a minute ahead", () => {
    expect(defaultCallbackTime(at("2026-12-14T10:14:00Z"), ZAGREB)).toBe("11:15")
    expect(defaultCallbackTime(at("2026-12-14T10:14:30Z"), ZAGREB)).toBe("11:30")
    expect(defaultCallbackTime(at("2026-12-14T10:15:00Z"), ZAGREB)).toBe("11:30")
  })

  it("rolls into the next hour", () => {
    expect(defaultCallbackTime(at("2026-12-14T10:46:00Z"), ZAGREB)).toBe("12:00")
  })

  it("handles a zone on the 45th minute", () => {
    // 00:07 UTC = 05:52 in Kathmandu (UTC+5:45); the next quarter is 06:00.
    expect(defaultCallbackTime(at("2027-01-01T00:07:00Z"), "Asia/Kathmandu")).toBe("06:00")
  })
})

describe("quickPick", () => {
  const now = at("2026-12-14T10:07:20Z") // Mon 14 Dec, 11:07:20 in Zagreb

  it("In 1 hour is an hour ahead, rounded up to 5 minutes", () => {
    expect(quickPick("in_1_hour", now, ZAGREB, "09:00")).toEqual({
      date: "2026-12-14",
      time: "12:10",
    })
  })

  it("In 1 hour can land on the next day", () => {
    expect(quickPick("in_1_hour", at("2026-12-14T22:30:00Z"), ZAGREB, "09:00")).toEqual({
      date: "2026-12-15",
      time: "00:30",
    })
  })

  it("the other picks change the day and keep the time field", () => {
    expect(quickPick("tomorrow", now, ZAGREB, "09:30")).toEqual({ date: "2026-12-15", time: "09:30" })
    expect(quickPick("in_2_days", now, ZAGREB, "09:30")).toEqual({ date: "2026-12-16", time: "09:30" })
    expect(quickPick("next_week", now, ZAGREB, "09:30")).toEqual({ date: "2026-12-21", time: "09:30" })
  })

  it("counts days in the user's timezone", () => {
    // 23:30 UTC on the 14th is already the 15th in Zagreb, so tomorrow is the 16th.
    expect(quickPick("tomorrow", at("2026-12-14T23:30:00Z"), ZAGREB, "09:00").date).toBe("2026-12-16")
    expect(quickPick("tomorrow", at("2026-12-14T23:30:00Z"), "America/New_York", "09:00").date).toBe(
      "2026-12-15",
    )
  })

  it("falls back to the default time when the field isn't a time", () => {
    expect(quickPick("tomorrow", now, ZAGREB, "").time).toBe("11:15")
    expect(quickPick("tomorrow", now, ZAGREB, "9:5").time).toBe("11:15")
  })

  it("keeps the time across the change to summer time", () => {
    // Sat 27 Mar 2027 + 1 day = Sun 28 Mar; 09:00 still means 09:00 local.
    const pick = quickPick("tomorrow", at("2027-03-27T10:00:00Z"), ZAGREB, "09:00")
    expect(pick).toEqual({ date: "2027-03-28", time: "09:00" })
    expect(iso(localToUtc(pick, ZAGREB))).toBe("2027-03-28T07:00:00.000Z")
  })

  it("is always in the future", () => {
    for (const id of ["in_1_hour", "tomorrow", "in_2_days", "next_week"] as const) {
      expect(isNotInFuture(quickPick(id, now, ZAGREB, "09:00"), now, ZAGREB)).toBe(false)
    }
  })
})

describe("isNotInFuture", () => {
  const now = at("2026-12-14T10:00:00Z") // 11:00 in Zagreb

  it("blocks the past and the present", () => {
    expect(isNotInFuture({ date: "2026-12-14", time: "10:59" }, now, ZAGREB)).toBe(true)
    expect(isNotInFuture({ date: "2026-12-14", time: "11:00" }, now, ZAGREB)).toBe(true)
    expect(isNotInFuture({ date: "2026-12-13", time: "23:59" }, now, ZAGREB)).toBe(true)
  })

  it("allows the future", () => {
    expect(isNotInFuture({ date: "2026-12-14", time: "11:01" }, now, ZAGREB)).toBe(false)
    expect(isNotInFuture({ date: "2026-12-15", time: "00:00" }, now, ZAGREB)).toBe(false)
  })

  it("treats an incomplete value as not valid", () => {
    expect(isNotInFuture({ date: "", time: "11:30" }, now, ZAGREB)).toBe(true)
    expect(isNotInFuture({ date: "2026-12-15", time: "" }, now, ZAGREB)).toBe(true)
  })
})

describe("calendar day helpers", () => {
  it("round-trip a day through the date picker's Date", () => {
    for (const day of ["2026-12-14", "2027-03-28", "2027-10-31", "2028-02-29", "2026-01-01"]) {
      expect(dateToDay(dayToDate(day)!)).toBe(day)
    }
  })

  it("dayToDate is undefined for something that isn't a day", () => {
    expect(dayToDate("")).toBeUndefined()
    expect(dayToDate("2026-02-30")).toBeUndefined()
  })

  it("formats a day without moving it to another one", () => {
    expect(formatCalendarDay("2026-12-14")).toBe("Mon, 14 Dec 2026")
    expect(formatCalendarDay("2027-01-01")).toBe("Fri, 1 Jan 2027")
    expect(formatCalendarDay("nope")).toBe("nope")
  })
})
