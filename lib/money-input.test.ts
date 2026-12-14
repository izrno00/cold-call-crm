import { describe, expect, it } from "vitest"

import { amountToText, AMOUNT_MAX, parseAmount } from "./money-input"

const value = (text: string, options?: Parameters<typeof parseAmount>[1]) => {
  const result = parseAmount(text, options)
  return result.ok ? result.value : result.error
}

describe("parseAmount", () => {
  it("accepts the Croatian and the English way", () => {
    expect(value("1.200,50")).toBe(1200.5)
    expect(value("1,200.50")).toBe(1200.5)
    expect(value("1200,5")).toBe(1200.5)
    expect(value("1.200")).toBe(1200)
    expect(value("€ 1 200")).toBe(1200)
  })

  it("allows 0 only when asked to", () => {
    expect(value("0", { name: "sale amount" })).toBe("The sale amount must be more than 0.")
    expect(value("0", { allowZero: true })).toBe(0)
    expect(value("0,00 €", { allowZero: true })).toBe(0)
    expect(value("-1", { allowZero: true })).toMatch(/Enter an amount/)
  })

  it("names the amount in its messages", () => {
    expect(value("", { name: "commission" })).toBe("Enter the commission.")
    expect(value("10000000000", { name: "commission" })).toBe("The commission is too high.")
    expect(value("")).toBe("Enter the amount.")
  })

  it("refuses text, more than 2 decimals and more than the column holds", () => {
    expect(value("abc")).toMatch(/Enter an amount/)
    expect(value("12,345")).toMatch(/at most 2 decimals/)
    expect(value("9999999999,99")).toBe(AMOUNT_MAX)
  })

  it("has no rounding noise", () => {
    expect(value("1,1")).toBe(1.1)
    expect(value("4.35")).toBe(4.35)
    expect(value("1.005,15")).toBe(1005.15)
  })
})

describe("amountToText", () => {
  it("reads back as the same amount", () => {
    for (const amount of [0, 0.05, 99.99, 1200, 1200.5, 1234.56, AMOUNT_MAX]) {
      expect(value(amountToText(amount), { allowZero: true })).toBe(amount)
    }
    expect(amountToText(null)).toBe("")
    expect(amountToText(1200)).toBe("1200")
    expect(amountToText(1200.5)).toBe("1200,50")
  })
})
