import { describe, expect, it } from "vitest"

import { formatDecimal, parseCount, parseDecimal } from "./numbers"

describe("parseDecimal", () => {
  it("reads decimal commas and points", () => {
    expect(parseDecimal("4,2")).toBe(4.2)
    expect(parseDecimal("4.2")).toBe(4.2)
    expect(parseDecimal("5")).toBe(5)
    expect(parseDecimal(" -3,5 ")).toBe(-3.5)
  })

  it("drops thousands separators", () => {
    expect(parseDecimal("1.234,5")).toBe(1234.5)
    expect(parseDecimal("1,234.5")).toBe(1234.5)
    expect(parseDecimal("1 234,5")).toBe(1234.5)
  })

  it("rejects empty and non-numeric values", () => {
    expect(parseDecimal("")).toBeNull()
    expect(parseDecimal(undefined)).toBeNull()
    expect(parseDecimal("abc")).toBeNull()
    expect(parseDecimal("1,2,3")).toBeNull()
    expect(parseDecimal("1,55E+19")).toBeNull()
  })
})

describe("parseCount", () => {
  it("reads non-negative integers", () => {
    expect(parseCount("82")).toBe(82)
    expect(parseCount("82,0")).toBe(82)
  })

  it("rejects fractions, negatives and huge values", () => {
    expect(parseCount("4,5")).toBeNull()
    expect(parseCount("-1")).toBeNull()
    expect(parseCount("99999999999")).toBeNull()
  })
})

describe("formatDecimal", () => {
  it("writes a decimal comma", () => {
    expect(formatDecimal(4.2)).toBe("4,2")
    expect(formatDecimal(1500)).toBe("1500")
  })
})
