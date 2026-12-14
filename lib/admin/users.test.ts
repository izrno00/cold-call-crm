import { describe, expect, it } from "vitest"

import { lostReasonRows, openDealsText, parseAuditLimit, parseUserView, userSearch } from "./users"

const TODAY = "2026-12-13"

describe("parseUserView", () => {
  it("opens on the current month and the first page", () => {
    expect(parseUserView({}, TODAY)).toEqual({ month: "2026-12", page: 1 })
  })

  it("reads the month and the page", () => {
    expect(parseUserView({ month: "2026-11", page: "2" }, TODAY)).toEqual({
      month: "2026-11",
      page: 2,
    })
  })

  it("has no All time, and no month that hasn't started", () => {
    for (const month of ["all", "2027-01", "2026-13", "x", ""]) {
      expect(parseUserView({ month }, TODAY).month).toBe("2026-12")
    }
  })
})

describe("userSearch", () => {
  it("leaves the defaults out and reads back the same", () => {
    expect(userSearch({ month: "2026-12" }, TODAY)).toBe("")
    expect(userSearch({ month: "2026-11" }, TODAY)).toBe("?month=2026-11")
    const view = { month: "2026-11", page: 3 }
    const params = Object.fromEntries(new URLSearchParams(userSearch(view, TODAY)))
    expect(parseUserView(params, TODAY)).toEqual(view)
  })
})

describe("lostReasonRows", () => {
  it("puts the most common first and keeps the pop-up's order for the rest", () => {
    expect(
      lostReasonRows({ none: 1, wrong_number: 1, too_expensive: 3, not_interested: 1 }),
    ).toEqual([
      { reason: "too_expensive", label: "Too expensive", count: 3 },
      { reason: "not_interested", label: "Not interested", count: 1 },
      { reason: "wrong_number", label: "Wrong number", count: 1 },
      { reason: "none", label: "No reason", count: 1 },
    ])
  })

  it("is empty without Lost calls", () => {
    expect(lostReasonRows({})).toEqual([])
    expect(lostReasonRows({ has_someone: 0 })).toEqual([])
  })
})

describe("openDealsText", () => {
  it("adds up the open deals and names the statuses that have any", () => {
    expect(openDealsText({ demo_awaiting: 1, demo_sent: 0, pending_payment: 2 })).toBe(
      "3 open deals: 1 Demo awaiting, 2 Pending payment",
    )
    expect(openDealsText({ demo_awaiting: 0, demo_sent: 1, pending_payment: 0 })).toBe(
      "1 open deal: 1 Demo sent",
    )
  })

  it("is null without open deals", () => {
    expect(openDealsText({ demo_awaiting: 0, demo_sent: 0, pending_payment: 0 })).toBeNull()
  })
})

describe("parseAuditLimit", () => {
  it("reads whole numbers from 0 to 1000", () => {
    expect(parseAuditLimit("0")).toBe(0)
    expect(parseAuditLimit(" 25 ")).toBe(25)
    expect(parseAuditLimit("007")).toBe(7)
    expect(parseAuditLimit("1000")).toBe(1000)
  })

  it("refuses everything else", () => {
    for (const text of ["", " ", "-1", "1001", "2.5", "2,5", "1e2", "0x10", "ten"]) {
      expect(parseAuditLimit(text)).toBeNull()
    }
  })
})
