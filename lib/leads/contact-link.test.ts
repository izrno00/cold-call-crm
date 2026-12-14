import { describe, expect, it } from "vitest"

import { demoContactHref } from "./contact-link"

describe("demoContactHref", () => {
  it("writes an email", () => {
    expect(demoContactHref("email", " ana@salon.hr ", null)).toBe("mailto:ana@salon.hr")
    expect(demoContactHref("email", "ask for Ana", null)).toBeNull()
  })

  it("opens a WhatsApp chat, with the lead's country code", () => {
    expect(demoContactHref("whatsapp", "099 783 8140", null)).toBe("https://wa.me/385997838140")
    expect(demoContactHref("whatsapp", "+386 40 123 456", "Croatia")).toBe("https://wa.me/38640123456")
    expect(demoContactHref("whatsapp", "the owner's phone", "Croatia")).toBeNull()
  })

  it("opens a page of that network only", () => {
    expect(demoContactHref("instagram", "instagram.com/salon.ana", null)).toBe(
      "https://instagram.com/salon.ana",
    )
    expect(demoContactHref("facebook", "https://www.facebook.com/salon", null)).toBe(
      "https://www.facebook.com/salon",
    )
    expect(demoContactHref("facebook", "https://instagram.com/salon", null)).toBeNull()
    expect(demoContactHref("instagram", "@salon.ana", null)).toBeNull()
    expect(demoContactHref("facebook", "javascript:alert(1)", null)).toBeNull()
  })
})
