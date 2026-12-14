import { describe, expect, it } from "vitest"

import type { LeadStatus } from "../status"
import { statusDetailKeys } from "./status-details"

const base = {
  status: "new" as LeadStatus,
  callback_at: null,
  demo_contact: null,
  demo_link: null,
  demo_sent_at: null,
  demo_note: null,
  follow_up_at: null,
  agreed_price: null,
  lost_reason: null,
}

describe("statusDetailKeys", () => {
  it("shows nothing for a new lead", () => {
    expect(statusDetailKeys(base)).toEqual([])
  })

  it("shows the callback time only while the lead is Call later", () => {
    const lead = { ...base, callback_at: "2026-12-14T13:30:00Z" }
    expect(statusDetailKeys({ ...lead, status: "call_later" })).toEqual(["callback_at"])
    expect(statusDetailKeys({ ...lead, status: "no_answer" })).toEqual([])
  })

  it("shows the demo contact from Demo awaiting on", () => {
    const lead = { ...base, demo_contact: "ana@salon.hr" }
    expect(statusDetailKeys({ ...lead, status: "demo_awaiting" })).toEqual(["demo_contact"])
    expect(statusDetailKeys({ ...lead, status: "lost" })).toEqual([])
  })

  it("shows an earlier demo of a Demo awaiting lead only when asked", () => {
    const lead = {
      ...base,
      demo_contact: "ana@salon.hr",
      demo_link: "https://demo.example.com",
      demo_sent_at: "2026-12-10T10:00:00Z",
    }
    const keys = ["demo_contact", "demo_link", "demo_sent_at"]
    expect(statusDetailKeys({ ...lead, status: "demo_awaiting" })).toEqual(["demo_contact"])
    expect(statusDetailKeys({ ...lead, status: "demo_awaiting" }, { earlierDemo: true })).toEqual(keys)
    expect(statusDetailKeys({ ...lead, status: "lost" }, { earlierDemo: true })).toEqual([])
  })

  it("shows the link, sent date and note once the demo is sent", () => {
    const lead = {
      ...base,
      demo_contact: "ana@salon.hr",
      demo_link: "https://demo.test/x",
      demo_sent_at: "2026-12-14T09:00:00Z",
      demo_note: "Mention the booking page",
    }
    expect(statusDetailKeys({ ...lead, status: "demo_sent" })).toEqual([
      "demo_contact",
      "demo_link",
      "demo_sent_at",
      "demo_note",
    ])
    expect(statusDetailKeys({ ...lead, status: "demo_awaiting" })).toEqual(["demo_contact"])
  })

  it("shows the follow-up, and keeps the demo in view after a No answer", () => {
    const lead = {
      ...base,
      demo_contact: "ana@salon.hr",
      demo_link: "https://demo.test/x",
      demo_sent_at: "2026-12-14T09:00:00Z",
      follow_up_at: "2026-12-15T23:00:00Z",
    }
    const keys = ["demo_contact", "demo_link", "demo_sent_at", "follow_up_at"]
    expect(statusDetailKeys({ ...lead, status: "demo_sent" })).toEqual(keys)
    expect(statusDetailKeys({ ...lead, status: "no_answer" })).toEqual(keys)
    expect(statusDetailKeys({ ...lead, status: "no_answer", follow_up_at: null })).toEqual([])
  })

  it("shows the price for Pending payment and Sold", () => {
    const lead = { ...base, agreed_price: 1200 }
    expect(statusDetailKeys({ ...lead, status: "pending_payment" })).toEqual(["agreed_price"])
    expect(statusDetailKeys({ ...lead, status: "sold" })).toEqual(["agreed_price"])
    expect(statusDetailKeys({ ...lead, status: "demo_sent" })).toEqual([])
  })

  it("shows a price of zero", () => {
    expect(
      statusDetailKeys({ ...base, status: "pending_payment", agreed_price: 0 }),
    ).toEqual(["agreed_price"])
  })

  it("shows the lost reason only for Lost", () => {
    const lead = { ...base, lost_reason: "too_expensive" }
    expect(statusDetailKeys({ ...lead, status: "lost" })).toEqual(["lost_reason"])
    expect(statusDetailKeys({ ...lead, status: "new" })).toEqual([])
  })
})
