import { describe, expect, it } from "vitest"

import { formatMoney } from "./money"

/** Intl puts a no-break space before the euro sign. */
const plain = (text: string) => text.replace(/\s/g, " ")

describe("formatMoney", () => {
  it("formats euros the Croatian way by default", () => {
    expect(plain(formatMoney(1234.5))).toBe("1.234,50 €")
    expect(plain(formatMoney(0))).toBe("0,00 €")
    expect(plain(formatMoney(99))).toBe("99,00 €")
  })

  it("groups thousands from four digits up", () => {
    expect(plain(formatMoney(1200))).toBe("1.200,00 €")
    expect(plain(formatMoney(1_250_000.99))).toBe("1.250.000,99 €")
  })

  it("rounds to cents", () => {
    expect(plain(formatMoney(10.005))).toMatch(/^10,0[01] €$/)
    expect(plain(formatMoney(10.126))).toBe("10,13 €")
  })

  it("follows another locale when asked", () => {
    expect(plain(formatMoney(1234.5, { locale: "en-GB" }))).toBe("€1,234.50")
  })
})
