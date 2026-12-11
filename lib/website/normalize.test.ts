import { describe, expect, it } from "vitest"

import { cleanUrl, normalizeDomain } from "./normalize"

describe("cleanUrl", () => {
  it("returns null for empty input", () => {
    expect(cleanUrl(undefined)).toBeNull()
    expect(cleanUrl(null)).toBeNull()
    expect(cleanUrl("   ")).toBeNull()
  })

  it("keeps a normal URL", () => {
    expect(cleanUrl(" http://gtdetailing.hr/ ")).toBe("http://gtdetailing.hr/")
  })

  it("adds https:// when the scheme is missing", () => {
    expect(cleanUrl("www.salon.hr")).toBe("https://www.salon.hr/")
    expect(cleanUrl("salon.hr/kontakt")).toBe("https://salon.hr/kontakt")
    expect(cleanUrl("//salon.hr")).toBe("https://salon.hr/")
  })

  it("decodes a percent-encoded query in the path", () => {
    expect(
      cleanUrl("https://www.facebook.com/profile.php%3Fid%3D100089878215652"),
    ).toBe("https://www.facebook.com/profile.php?id=100089878215652")
  })

  it("decodes double encoding (at most 2 passes)", () => {
    const url = cleanUrl("http://facebook.com/Mati%25C4%2587%2520servis")
    expect(url).toBe("http://facebook.com/Mati%C4%87%20servis")
    expect(decodeURI(url!)).toBe("http://facebook.com/Matić servis")
  })

  it("stops decoding at a malformed sequence", () => {
    expect(cleanUrl("https://salon.hr/100%")).toBe("https://salon.hr/100%")
  })

  it("drops tracking params and keeps the rest", () => {
    expect(
      cleanUrl(
        "https://www.instagram.com/fixclean%3Figsh%3DMWptaG91YjZvd3FyeQ%3D%3D%26utm_source%3Dqr",
      ),
    ).toBe("https://www.instagram.com/fixclean")
    expect(cleanUrl("https://salon.hr/?fbclid=abc&page=2&utm_medium=x")).toBe(
      "https://salon.hr/?page=2",
    )
  })

  it("drops a trailing dot on the host", () => {
    expect(cleanUrl("https://salon.hr./")).toBe("https://salon.hr/")
  })

  it("rejects URLs with credentials", () => {
    expect(cleanUrl("https://user:pw@salon.hr/")).toBeNull()
  })

  it("lower-cases the host", () => {
    expect(cleanUrl("HTTPS://WWW.Salon.HR/Page")).toBe("https://www.salon.hr/Page")
  })

  it("returns null for garbage", () => {
    expect(cleanUrl("n/a")).toBeNull()
    expect(cleanUrl("nema")).toBeNull()
    expect(cleanUrl("javascript:alert(1)")).toBeNull()
    expect(cleanUrl("mailto:a@b.hr")).toBeNull()
    expect(cleanUrl("ftp://salon.hr")).toBeNull()
    expect(cleanUrl("http://localhost:3000")).toBeNull()
    expect(cleanUrl("http://192.168.1.1/")).toBeNull()
    expect(cleanUrl("salon .hr")).toBeNull()
  })

  it("accepts internationalized domains", () => {
    const url = cleanUrl("https://čišćenje.hr")
    expect(url).toMatch(/^https:\/\/xn--[a-z0-9-]+\.hr\/$/)
    expect(normalizeDomain("https://www.čišćenje.hr")).toBe(new URL(url!).hostname)
  })
})

describe("normalizeDomain", () => {
  it("returns the lower-case host without www. and path", () => {
    expect(normalizeDomain("https://www.Salon.hr/kontakt?x=1")).toBe("salon.hr")
    expect(normalizeDomain("salon.hr")).toBe("salon.hr")
    expect(normalizeDomain("http://shop.salon.hr")).toBe("shop.salon.hr")
  })

  it("returns null for garbage", () => {
    expect(normalizeDomain("")).toBeNull()
    expect(normalizeDomain("not a url")).toBeNull()
  })
})
