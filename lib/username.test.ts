import { describe, expect, it } from "vitest"

import { isValidUsername, normalizeUsername } from "./username"

describe("normalizeUsername", () => {
  it("trims and lower-cases", () => {
    expect(normalizeUsername("  Ivan.Zrno ")).toBe("ivan.zrno")
  })
})

describe("isValidUsername", () => {
  it("accepts 3–30 chars of a-z 0-9 _ . -", () => {
    expect(isValidUsername("abc")).toBe(true)
    expect(isValidUsername("ivan_zrno-1.x")).toBe(true)
    expect(isValidUsername("a".repeat(30))).toBe(true)
  })

  it("accepts upper case and surrounding spaces (normalized first)", () => {
    expect(isValidUsername(" Ivan ")).toBe(true)
  })

  it("rejects too short or too long", () => {
    expect(isValidUsername("ab")).toBe(false)
    expect(isValidUsername("a".repeat(31))).toBe(false)
  })

  it("rejects other characters", () => {
    expect(isValidUsername("ivan zrno")).toBe(false)
    expect(isValidUsername("ivan@zrno")).toBe(false)
    expect(isValidUsername("ivančić")).toBe(false)
    expect(isValidUsername("")).toBe(false)
  })
})
