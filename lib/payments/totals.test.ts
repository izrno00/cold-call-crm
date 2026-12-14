import { describe, expect, it } from "vitest"

import { commissionTotals } from "./totals"

describe("commissionTotals", () => {
  it("is all zeros without commissions", () => {
    expect(commissionTotals([])).toEqual({ sales: 0, earned: 0, paid: 0, owed: 0 })
  })

  it("adds up what is earned, paid and owed, and counts a commission of 0", () => {
    expect(
      commissionTotals([
        { amount: 200, paid: 0 },
        { amount: 150, paid: 60 },
        { amount: 250, paid: 250 },
        { amount: 0, paid: 0 },
      ]),
    ).toEqual({ sales: 4, earned: 600, paid: 310, owed: 290 })
  })

  it("is exact to the cent", () => {
    const rows = Array.from({ length: 1000 }, () => ({ amount: 0.1, paid: 0.07 }))
    expect(commissionTotals(rows)).toEqual({ sales: 1000, earned: 100, paid: 70, owed: 30 })
    expect(commissionTotals([{ amount: 1.15, paid: 1.14 }]).owed).toBe(0.01)
  })
})
