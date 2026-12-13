import { describe, expect, it } from "vitest"

import { addCalendarDays } from "../time"
import {
  chartPoints,
  comparisonText,
  countText,
  periodTotals,
  type ChartPoint,
  type DailyRow,
} from "./period"

/** Rows from the 1st of last month to `today`, as the database returns them. */
function rows(today: string, dialsOn: (day: string) => number = () => 1): DailyRow[] {
  const lastMonth = addCalendarDays(`${today.slice(0, 7)}-01`, -1)
  const result: DailyRow[] = []
  for (let day = `${lastMonth.slice(0, 7)}-01`; day <= today; day = addCalendarDays(day, 1)) {
    result.push({ day, dials: dialsOn(day), positives: 0, sales: 0 })
  }
  return result
}

/** One dial on each of the given days. */
const only = (...days: string[]) => (day: string) => (days.includes(day) ? 1 : 0)

describe("periodTotals, month", () => {
  it("compares with the same day of last month", () => {
    expect(periodTotals(rows("2026-12-13"), "dials", "month")).toEqual({
      current: 13,
      previousSameDay: 13,
    })
  })

  it("includes today and the same day last month, but not the day after", () => {
    const on = (day: string) => periodTotals(rows("2026-12-13", only(day)), "dials", "month")
    expect(on("2026-12-13")).toEqual({ current: 1, previousSameDay: 0 })
    expect(on("2026-12-01")).toEqual({ current: 1, previousSameDay: 0 })
    expect(on("2026-11-30")).toEqual({ current: 0, previousSameDay: 0 })
    expect(on("2026-11-14")).toEqual({ current: 0, previousSameDay: 0 })
    expect(on("2026-11-13")).toEqual({ current: 0, previousSameDay: 1 })
    expect(on("2026-11-01")).toEqual({ current: 0, previousSameDay: 1 })
  })

  it("on the 1st, compares one day with one day", () => {
    expect(periodTotals(rows("2026-12-01"), "dials", "month")).toEqual({
      current: 1,
      previousSameDay: 1,
    })
  })

  it("on 31 March, compares with all of February", () => {
    expect(periodTotals(rows("2027-03-31"), "dials", "month")).toEqual({
      current: 31,
      previousSameDay: 28,
    })
    expect(periodTotals(rows("2027-03-28"), "dials", "month").previousSameDay).toBe(28)
    expect(periodTotals(rows("2027-03-27"), "dials", "month").previousSameDay).toBe(27)
  })

  it("knows about leap years", () => {
    expect(periodTotals(rows("2028-03-31"), "dials", "month").previousSameDay).toBe(29)
    expect(periodTotals(rows("2028-02-29"), "dials", "month")).toEqual({
      current: 29,
      previousSameDay: 29,
    })
  })

  it("compares January with December of the year before", () => {
    const days = rows("2027-01-05", only("2026-12-05", "2026-12-06", "2027-01-01"))
    expect(periodTotals(days, "dials", "month")).toEqual({ current: 1, previousSameDay: 1 })
  })
})

describe("periodTotals, week", () => {
  // 2026-12-14 is a Monday.
  it("on Monday, compares one day with one day", () => {
    const on = (day: string) => periodTotals(rows("2026-12-14", only(day)), "dials", "week")
    expect(on("2026-12-14")).toEqual({ current: 1, previousSameDay: 0 })
    expect(on("2026-12-13")).toEqual({ current: 0, previousSameDay: 0 })
    expect(on("2026-12-08")).toEqual({ current: 0, previousSameDay: 0 })
    expect(on("2026-12-07")).toEqual({ current: 0, previousSameDay: 1 })
    expect(on("2026-12-06")).toEqual({ current: 0, previousSameDay: 0 })
  })

  it("on Sunday, compares seven days with seven days", () => {
    expect(periodTotals(rows("2026-12-13"), "dials", "week")).toEqual({
      current: 7,
      previousSameDay: 7,
    })
    // The week before that isn't in it.
    const days = rows("2026-12-13", only("2026-11-29"))
    expect(periodTotals(days, "dials", "week")).toEqual({ current: 0, previousSameDay: 0 })
  })

  it("follows a week that spans two months", () => {
    // Wednesday 2 December; the week started on Monday 30 November.
    const days = rows("2026-12-02", only("2026-11-30", "2026-12-02", "2026-11-23", "2026-11-26"))
    expect(periodTotals(days, "dials", "week")).toEqual({ current: 2, previousSameDay: 1 })
  })

  it("finds last week on the 1st of March, the shortest range", () => {
    // Monday 1 March 2027; the rows start on 1 February.
    expect(periodTotals(rows("2027-03-01"), "dials", "week")).toEqual({
      current: 1,
      previousSameDay: 1,
    })
  })
})

describe("periodTotals, values", () => {
  it("adds up the chosen metric", () => {
    const days = rows("2026-12-02").map((row) => ({ ...row, dials: 5, positives: 2 }))
    expect(periodTotals(days, "dials", "month")).toEqual({ current: 10, previousSameDay: 10 })
    expect(periodTotals(days, "positives", "month")).toEqual({ current: 4, previousSameDay: 4 })
    expect(periodTotals(days, "sales", "month")).toEqual({ current: 0, previousSameDay: 0 })
  })

  it("is 0 without calls, and without rows", () => {
    const zero = { current: 0, previousSameDay: 0 }
    expect(periodTotals(rows("2026-12-13", () => 0), "dials", "month")).toEqual(zero)
    expect(periodTotals(rows("2026-12-13", () => 0), "dials", "week")).toEqual(zero)
    expect(periodTotals([], "dials", "month")).toEqual(zero)
  })
})

describe("comparisonText", () => {
  it("says more, fewer or the same", () => {
    expect(comparisonText({ current: 84, previousSameDay: 72 }, "month")).toBe(
      "12 more than by this day last month",
    )
    expect(comparisonText({ current: 4, previousSameDay: 7 }, "month")).toBe(
      "3 fewer than by this day last month",
    )
    expect(comparisonText({ current: 5, previousSameDay: 5 }, "week")).toBe(
      "The same as by this day last week",
    )
    expect(comparisonText({ current: 0, previousSameDay: 0 }, "month")).toBe(
      "The same as by this day last month",
    )
  })
})

describe("countText", () => {
  it("uses the singular for 1 only", () => {
    expect(countText(1, "dials")).toBe("1 dial")
    expect(countText(84, "dials")).toBe("84 dials")
    expect(countText(1, "positives")).toBe("1 positive answer")
    expect(countText(0, "sales")).toBe("0 sales")
  })
})

/** The labels of the first and last point a line has, or null if it has none. */
function span(points: ChartPoint[], line: "current" | "previous" | "previousRest") {
  const labels = points.filter((point) => point[line] !== null).map((point) => point.label)
  return labels.length === 0 ? null : [labels[0], labels[labels.length - 1]]
}

/** The total a line ends on. */
function last(points: ChartPoint[], line: "current" | "previous" | "previousRest") {
  return points.findLast((point) => point[line] !== null)?.[line]
}

describe("chartPoints, month", () => {
  it("runs to the end of the longer month, and each line to its own last day", () => {
    const points = chartPoints(rows("2026-12-13"), "dials", "month")
    expect(points.map((point) => point.label)).toEqual(
      Array.from({ length: 31 }, (_, index) => String(index + 1)),
    )
    expect(span(points, "current")).toEqual(["1", "13"])
    expect(span(points, "previous")).toEqual(["1", "13"])
    expect(span(points, "previousRest")).toEqual(["13", "30"])
    expect(last(points, "previousRest")).toBe(30)
  })

  it("adds up day by day, and both previous lines share the joint day", () => {
    const points = chartPoints(
      rows("2026-12-03", only("2026-11-01", "2026-11-03", "2026-11-04", "2026-12-02")),
      "dials",
      "month",
    )
    expect(points.slice(0, 5)).toEqual([
      { label: "1", current: 0, previous: 1, previousRest: null },
      { label: "2", current: 1, previous: 1, previousRest: null },
      { label: "3", current: 1, previous: 2, previousRest: 2 },
      { label: "4", current: null, previous: null, previousRest: 3 },
      { label: "5", current: null, previous: null, previousRest: 3 },
    ])
  })

  it("has one point per line on the 1st, and the whole rest", () => {
    const points = chartPoints(rows("2026-12-01"), "dials", "month")
    expect(span(points, "current")).toEqual(["1", "1"])
    expect(span(points, "previous")).toEqual(["1", "1"])
    expect(span(points, "previousRest")).toEqual(["1", "30"])
  })

  it("on 31 March, ends the line of February on its last day, without a rest", () => {
    for (const [today, lastDay] of [["2027-03-31", "28"], ["2028-03-31", "29"]]) {
      const points = chartPoints(rows(today), "dials", "month")
      expect(points).toHaveLength(31)
      expect(span(points, "current")).toEqual(["1", "31"])
      expect(span(points, "previous")).toEqual(["1", lastDay])
      expect(last(points, "previous")).toBe(Number(lastDay))
      expect(span(points, "previousRest")).toBeNull()
    }
  })

  it("has no rest on the last day of the previous month's length", () => {
    expect(span(chartPoints(rows("2027-03-28"), "dials", "month"), "previousRest")).toBeNull()
    expect(span(chartPoints(rows("2027-03-27"), "dials", "month"), "previousRest")).toEqual([
      "27",
      "28",
    ])
  })

  it("is as long as the previous month when that was longer", () => {
    const points = chartPoints(rows("2027-02-28"), "dials", "month")
    expect(points).toHaveLength(31)
    expect(span(points, "current")).toEqual(["1", "28"])
    expect(span(points, "previousRest")).toEqual(["28", "31"])
  })

  it("compares January with December of the year before", () => {
    const points = chartPoints(rows("2027-01-05"), "dials", "month")
    expect(points).toHaveLength(31)
    expect(span(points, "previousRest")).toEqual(["5", "31"])
  })
})

describe("chartPoints, week", () => {
  it("has seven days, Monday first", () => {
    const points = chartPoints(rows("2026-12-14"), "dials", "week") // a Monday
    expect(points.map((point) => point.label)).toEqual([
      "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun",
    ])
    expect(span(points, "current")).toEqual(["Mon", "Mon"])
    expect(span(points, "previousRest")).toEqual(["Mon", "Sun"])
    expect(last(points, "previousRest")).toBe(7)
  })

  it("has no rest on Sunday", () => {
    const points = chartPoints(rows("2026-12-13"), "dials", "week")
    expect(points).toHaveLength(7)
    expect(span(points, "current")).toEqual(["Mon", "Sun"])
    expect(span(points, "previous")).toEqual(["Mon", "Sun"])
    expect(span(points, "previousRest")).toBeNull()
  })

  it("follows a week that spans two months", () => {
    const points = chartPoints(
      rows("2026-12-02", only("2026-11-30", "2026-12-02", "2026-11-23", "2026-11-26")),
      "dials",
      "week",
    )
    expect(points.map((point) => point.current)).toEqual([1, 1, 2, null, null, null, null])
    expect(points.map((point) => point.previous)).toEqual([1, 1, 1, null, null, null, null])
    expect(points.map((point) => point.previousRest)).toEqual([null, null, 1, 2, 2, 2, 2])
  })
})

describe("chartPoints, values", () => {
  it("ends on the totals of the headline", () => {
    const days = rows("2026-12-13", (day) => Number(day.slice(-2)) % 4)
    for (const period of ["month", "week"] as const) {
      const points = chartPoints(days, "dials", period)
      expect({
        current: last(points, "current"),
        previousSameDay: last(points, "previous"),
      }).toEqual(periodTotals(days, "dials", period))
    }
  })

  it("is flat at 0 without sales, and empty without rows", () => {
    const points = chartPoints(rows("2026-12-13"), "sales", "month")
    expect(points.every((point) => !point.current && !point.previous && !point.previousRest)).toBe(
      true,
    )
    expect(chartPoints([], "dials", "month")).toEqual([])
  })
})
