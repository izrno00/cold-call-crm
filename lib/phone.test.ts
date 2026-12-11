import { describe, expect, it } from "vitest"

import { normalizePhone, resolvePhoneCountry } from "./phone"

describe("resolvePhoneCountry", () => {
  it("accepts ISO-2 codes in any case", () => {
    expect(resolvePhoneCountry("HR")).toBe("HR")
    expect(resolvePhoneCountry("gb")).toBe("GB")
  })

  it("accepts English and local country names", () => {
    expect(resolvePhoneCountry("Croatia")).toBe("HR")
    expect(resolvePhoneCountry(" germany ")).toBe("DE")
    expect(resolvePhoneCountry("Hrvatska")).toBe("HR")
  })

  it("falls back to HR", () => {
    expect(resolvePhoneCountry(undefined)).toBe("HR")
    expect(resolvePhoneCountry("")).toBe("HR")
    expect(resolvePhoneCountry("Atlantis")).toBe("HR")
    expect(resolvePhoneCountry("ZZ")).toBe("HR")
  })
})

describe("normalizePhone", () => {
  it("normalizes an international number to E.164", () => {
    expect(normalizePhone("+385 99 783 8140")).toBe("+385997838140")
    expect(normalizePhone("+385 31 625 018", "HR")).toBe("+38531625018")
  })

  it("uses HR for a number without + by default", () => {
    expect(normalizePhone("099 783 8140")).toBe("+385997838140")
    expect(normalizePhone("099/783-8140")).toBe("+385997838140")
    expect(normalizePhone("00385 99 783 8140")).toBe("+385997838140")
  })

  it("uses the row's country", () => {
    expect(normalizePhone("020 7946 0958", "GB")).toBe("+442079460958")
    expect(normalizePhone("020 7946 0958", "United Kingdom")).toBe(
      "+442079460958",
    )
  })

  it("a + number ignores the country", () => {
    expect(normalizePhone("+44 20 7946 0958", "HR")).toBe("+442079460958")
  })

  it("takes the first valid number of several", () => {
    expect(normalizePhone("+385 1 234 5678, +385 91 111 2222")).toBe(
      "+38512345678",
    )
    expect(normalizePhone("n/a; 099 783 8140")).toBe("+385997838140")
  })

  it("returns null when it can't parse", () => {
    expect(normalizePhone("")).toBeNull()
    expect(normalizePhone(null)).toBeNull()
    expect(normalizePhone("abc")).toBeNull()
    expect(normalizePhone("12")).toBeNull()
  })
})
