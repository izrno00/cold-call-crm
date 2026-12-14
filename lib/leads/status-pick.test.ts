import { describe, expect, it } from "vitest"

import {
  contactToSave,
  defaultDemoChannel,
  demoContactDefault,
  parseDemoLink,
  parsePrice,
  pickDetails,
  quickPickPatch,
} from "./status-pick"

const lead = {
  phone: "099 111 2222",
  email: "ana@salon.hr",
  facebook_url: "https://www.facebook.com/salon",
  instagram_url: null,
  demo_channel: null,
  demo_contact: null,
}

describe("demoContactDefault", () => {
  it("takes the lead's own detail for each channel", () => {
    expect(demoContactDefault("email", lead)).toBe("ana@salon.hr")
    expect(demoContactDefault("whatsapp", lead)).toBe("099 111 2222")
    expect(demoContactDefault("facebook", lead)).toBe("https://www.facebook.com/salon")
    expect(demoContactDefault("instagram", lead)).toBe("")
  })

  it("prefers the last demo contact for the same channel only", () => {
    const used = { ...lead, demo_channel: "whatsapp" as const, demo_contact: "091 555 0000" }
    expect(demoContactDefault("whatsapp", used)).toBe("091 555 0000")
    expect(demoContactDefault("email", used)).toBe("ana@salon.hr")
  })

  it("is empty when the lead has nothing for the channel", () => {
    expect(demoContactDefault("email", { ...lead, email: null })).toBe("")
    expect(demoContactDefault("whatsapp", { ...lead, phone: null })).toBe("")
  })
})

describe("defaultDemoChannel", () => {
  it("starts on the last channel used", () => {
    expect(defaultDemoChannel({ ...lead, demo_channel: "facebook", demo_contact: "x" })).toBe("facebook")
  })

  it("otherwise the first channel that has a detail", () => {
    expect(defaultDemoChannel(lead)).toBe("email")
    expect(defaultDemoChannel({ ...lead, email: null })).toBe("whatsapp")
    expect(defaultDemoChannel({ ...lead, email: null, phone: null })).toBe("facebook")
  })

  it("falls back to email", () => {
    expect(
      defaultDemoChannel({ ...lead, email: null, phone: null, facebook_url: null }),
    ).toBe("email")
  })
})

describe("parsePrice", () => {
  const value = (text: string) => {
    const result = parsePrice(text)
    return result.ok ? result.value : result.error
  }

  it("accepts the Croatian and the English way", () => {
    expect(value("1.200,50")).toBe(1200.5)
    expect(value("1200.50")).toBe(1200.5)
    expect(value("1200,5")).toBe(1200.5)
    expect(value("1200")).toBe(1200)
    expect(value("1,200.50")).toBe(1200.5)
    expect(value("1 200,50")).toBe(1200.5)
  })

  it("reads a lone point and three digits as a thousands separator", () => {
    expect(value("1.200")).toBe(1200)
    expect(value("2.500")).toBe(2500)
    expect(value("1.200.000")).toBe(1_200_000)
  })

  it("keeps a point with one or two decimals as a decimal point", () => {
    expect(value("1.5")).toBe(1.5)
    expect(value("99.99")).toBe(99.99)
  })

  it("ignores a euro sign and spaces", () => {
    expect(value("€ 450")).toBe(450)
    expect(value("450 EUR")).toBe(450)
    expect(value(" 450€ ")).toBe(450)
  })

  it("refuses empty, zero, negative and non-numbers", () => {
    expect(value("")).toMatch(/Enter the agreed price/)
    expect(value("   ")).toMatch(/Enter the agreed price/)
    expect(value("0")).toMatch(/more than 0/)
    expect(value("0,00")).toMatch(/more than 0/)
    expect(value("-5")).toMatch(/Enter an amount/)
    expect(value("abc")).toMatch(/Enter an amount/)
    expect(value("12,3,4")).toMatch(/Enter an amount/)
  })

  it("refuses more than two decimals and absurd amounts", () => {
    expect(value("12,345")).toMatch(/at most 2 decimals/)
    expect(value("10000000000")).toMatch(/too high/)
    expect(value("9999999999,99")).toBe(9_999_999_999.99)
  })
})

describe("contactToSave", () => {
  it("keeps an email for the Email channel", () => {
    expect(contactToSave("email", " ana@salon.hr ")).toEqual({ email: "ana@salon.hr" })
    expect(contactToSave("email", "not an email")).toEqual({})
  })

  it("keeps a Facebook or Instagram contact only if it is a link to that site", () => {
    expect(contactToSave("facebook", "facebook.com/salon")).toEqual({
      facebook_url: "https://facebook.com/salon",
    })
    expect(contactToSave("instagram", "https://www.instagram.com/salon/")).toEqual({
      instagram_url: "https://www.instagram.com/salon/",
    })
    expect(contactToSave("facebook", "@salon")).toEqual({})
    expect(contactToSave("facebook", "https://instagram.com/salon")).toEqual({})
    expect(contactToSave("instagram", "https://example.com/salon")).toEqual({})
  })

  it("keeps nothing for WhatsApp, the phone is the lead's already", () => {
    expect(contactToSave("whatsapp", "099 111 2222")).toEqual({})
  })
})

describe("parseDemoLink", () => {
  const value = (text: string) => {
    const result = parseDemoLink(text)
    return result.ok ? result.value : null
  }

  it("takes a link, adding https:// when it is missing", () => {
    expect(value(" https://salon.vercel.app/demo ")).toBe("https://salon.vercel.app/demo")
    expect(value("http://salon.demo.hr/")).toBe("http://salon.demo.hr/")
    expect(value("salon.vercel.app")).toBe("https://salon.vercel.app/")
  })

  it("keeps an encoded path and every query parameter", () => {
    const link = "https://demo.test/a%2Fb?token=x%2By%3D&utm_source=mail#top"
    expect(value(link)).toBe(link)
    expect(parseDemoLink(value(link)!)).toEqual({ ok: true, value: link })
  })

  it("refuses what isn't a web link", () => {
    for (const text of [
      "",
      "demo",
      "soon, I hope",
      "https://demo .test",
      "javascript:alert(1)",
      "ftp://demo.test",
      "mailto:ana@salon.hr",
      "https://localhost:3000",
      `https://demo.test/${"a".repeat(2000)}`,
    ]) {
      expect(value(text), text).toBeNull()
    }
  })
})

describe("pickDetails", () => {
  it("is empty for New and No answer", () => {
    expect(pickDetails({ status: "new" })).toEqual({})
    expect(pickDetails({ status: "no_answer" })).toEqual({})
  })

  it("sends the callback time", () => {
    expect(
      pickDetails({ status: "call_later", callbackAt: "2026-12-14T13:30:00.000Z" }),
    ).toEqual({ callback_at: "2026-12-14T13:30:00.000Z" })
  })

  it("sends the demo contact and a contact worth saving", () => {
    expect(
      pickDetails({
        status: "demo_awaiting",
        channel: "email",
        contact: " ana@salon.hr ",
        notes: "Asked for a demo",
      }),
    ).toEqual({
      demo_channel: "email",
      demo_contact: "ana@salon.hr",
      email: "ana@salon.hr",
      notes: "Asked for a demo",
    })
  })

  it("adds the price for Pending payment", () => {
    expect(
      pickDetails({ status: "pending_payment", channel: "whatsapp", contact: "099 111", price: 450 }),
    ).toEqual({ demo_channel: "whatsapp", demo_contact: "099 111", agreed_price: 450 })
  })

  it("sends the demo link and the note for the caller apart from the lead's note", () => {
    expect(
      pickDetails({
        status: "demo_sent",
        link: "https://demo.test/salon",
        demoNote: " Mention the booking page ",
      }),
    ).toEqual({ demo_link: "https://demo.test/salon", demo_note: "Mention the booking page" })
    expect(
      pickDetails({ status: "demo_sent", link: "https://demo.test/x", demoNote: "", notes: "Hi" }),
    ).toEqual({ demo_link: "https://demo.test/x", demo_note: "", notes: "Hi" })
  })

  it("sends a Lost reason, or none for Skip", () => {
    expect(pickDetails({ status: "lost", reason: "too_expensive" })).toEqual({
      lost_reason: "too_expensive",
    })
    expect(pickDetails({ status: "lost", reason: null })).toEqual({})
  })

  it("sends a note only when it was changed, and an emptied note as an empty string", () => {
    expect(pickDetails({ status: "lost", reason: null })).not.toHaveProperty("notes")
    expect(pickDetails({ status: "lost", reason: null, notes: "" })).toEqual({ notes: "" })
  })
})

describe("quickPickPatch", () => {
  const now = new Date("2026-12-14T10:00:00Z")

  it("counts a call and sets the last outcome", () => {
    expect(quickPickPatch({ call_count: 2, follow_up_at: null }, "no_answer", now)).toEqual({
      status: "no_answer",
      callback_at: null,
      follow_up_at: null,
      call_count: 3,
      last_call_at: "2026-12-14T10:00:00.000Z",
      last_call_status: "no_answer",
    })
  })

  it("keeps an open follow-up on No answer and clears it on New", () => {
    const lead = { call_count: 1, follow_up_at: "2026-12-16T23:00:00+00:00" }
    expect(quickPickPatch(lead, "no_answer", now).follow_up_at).toBe(lead.follow_up_at)
    expect(quickPickPatch(lead, "new", now).follow_up_at).toBeNull()
  })
})
