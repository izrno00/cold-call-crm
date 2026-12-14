import { describe, expect, it } from "vitest"

import { parseSalesView, salesPageCount, salesSearch } from "./view"

const TODAY = "2026-12-13"

describe("parseSalesView", () => {
  it("opens on the current month", () => {
    expect(parseSalesView({}, TODAY)).toEqual({ month: "2026-12", page: 1 })
  })

  it("reads the month and the page", () => {
    expect(parseSalesView({ month: "all", page: "3" }, TODAY)).toEqual({ month: "all", page: 3 })
    expect(parseSalesView({ month: "2026-11", page: ["2", "9"] }, TODAY)).toEqual({
      month: "2026-11",
      page: 2,
    })
  })

  it("drops a broken page", () => {
    for (const page of ["0", "-1", "1.5", "x", ""]) {
      expect(parseSalesView({ page }, TODAY).page).toBe(1)
    }
    expect(parseSalesView({ page: "999999999" }, TODAY).page).toBe(100_000)
  })
})

describe("salesSearch", () => {
  it("leaves the defaults out and reads back the same", () => {
    expect(salesSearch({ month: "2026-12", page: 1 }, TODAY)).toBe("")
    for (const view of [
      { month: "all", page: 1 },
      { month: "2026-11", page: 4 },
      { month: "2026-12", page: 2 },
    ]) {
      const params = Object.fromEntries(new URLSearchParams(salesSearch(view, TODAY)))
      expect(parseSalesView(params, TODAY)).toEqual(view)
    }
  })
})

describe("salesPageCount", () => {
  it("has 50 sales a page and at least one page", () => {
    expect([0, 1, 50, 51, 101].map(salesPageCount)).toEqual([1, 1, 1, 2, 3])
  })
})
