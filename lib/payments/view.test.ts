import { describe, expect, it } from "vitest"

import { parsePaymentsView, paymentsPageCount, paymentsSearch } from "./view"

describe("parsePaymentsView", () => {
  it("opens on the first page of both tables", () => {
    expect(parsePaymentsView({})).toEqual({ sales: 1, history: 1 })
  })

  it("reads each page on its own and drops broken ones", () => {
    expect(parsePaymentsView({ sales: "2", history: "x" })).toEqual({ sales: 2, history: 1 })
    expect(parsePaymentsView({ sales: "0", history: ["3", "9"] })).toEqual({ sales: 1, history: 3 })
  })
})

describe("paymentsSearch", () => {
  it("leaves the first pages out and reads back the same", () => {
    expect(paymentsSearch({ sales: 1, history: 1 })).toBe("")
    for (const view of [
      { sales: 2, history: 1 },
      { sales: 1, history: 3 },
      { sales: 4, history: 2 },
    ]) {
      const params = Object.fromEntries(new URLSearchParams(paymentsSearch(view)))
      expect(parsePaymentsView(params)).toEqual(view)
    }
  })
})

describe("paymentsPageCount", () => {
  it("has 50 rows a page and at least one page", () => {
    expect([0, 1, 50, 51].map(paymentsPageCount)).toEqual([1, 1, 1, 2])
  })
})
