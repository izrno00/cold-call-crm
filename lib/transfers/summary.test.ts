import { describe, expect, it } from "vitest"

import {
  acceptedText,
  cancelledText,
  dueWarning,
  endedText,
  leadsText,
  leftOutTexts,
  openDealsWarning,
  sendingText,
  sendTitle,
  sentText,
  statusCountsText,
  type Receiver,
} from "./summary"

const ana: Receiver = { id: "a", username: "ana", isAdmin: false }
const boss: Receiver = { id: "b", username: "boss", isAdmin: true }

describe("leadsText and sendTitle", () => {
  it("counts leads", () => {
    expect(leadsText(1)).toBe("1 lead")
    expect(leadsText(0)).toBe("0 leads")
    expect(leadsText(1200)).toBe("1,200 leads")
  })

  it("names a list or one lead, and counts a selection", () => {
    expect(sendTitle({ name: "Frizeri Osijek" })).toBe("Send Frizeri Osijek")
    expect(sendTitle({ count: 12 })).toBe("Send 12 leads")
    expect(sendTitle({ count: 1 })).toBe("Send 1 lead")
  })
})

describe("leftOutTexts", () => {
  it("is empty when everything goes", () => {
    expect(leftOutTexts({ sendable: 5, sold: 0, sending: 0 })).toEqual([])
  })

  it("says what stays, in the right number", () => {
    expect(leftOutTexts({ sendable: 5, sold: 3, sending: 2 })).toEqual([
      "3 sold leads stay with you.",
      "2 leads are already being sent.",
    ])
    expect(leftOutTexts({ sendable: 0, sold: 1, sending: 1 })).toEqual([
      "1 sold lead stays with you.",
      "1 lead is already being sent.",
    ])
  })

  it("says so when none of the leads are left", () => {
    expect(leftOutTexts({ sendable: 0, sold: 0, sending: 0 })).toEqual([
      "These leads are gone already.",
    ])
  })
})

describe("openDealsWarning", () => {
  const deals = { demo_awaiting: 1, demo_sent: 0, pending_payment: 2 }
  const text = (senderIsAdmin: boolean, receiver: Receiver | null) =>
    openDealsWarning(deals, { senderIsAdmin, receiver })?.text

  it("is null without open deals", () => {
    const none = { demo_awaiting: 0, demo_sent: 0, pending_payment: 0 }
    expect(openDealsWarning(none, { senderIsAdmin: true, receiver: ana })).toBeNull()
  })

  it("counts the deals", () => {
    expect(openDealsWarning(deals, { senderIsAdmin: true, receiver: ana })?.title).toBe(
      "3 open deals: 1 Demo awaiting, 2 Pending payment",
    )
  })

  it("says who gets the commission", () => {
    expect(text(true, ana)).toBe("If they sell, ana earns the commission.")
    expect(text(false, boss)).toBe("If they sell, you earn no commission.")
    expect(text(false, ana)).toBe("If they sell, the commission goes to ana, not you.")
  })

  it("is still true before a receiver is picked", () => {
    expect(text(true, null)).toBe("If they sell, the receiver earns the commission.")
    expect(text(false, null)).toBe("If they sell, you earn no commission.")
  })
})

describe("dueWarning", () => {
  it("is null when nothing is due", () => {
    expect(dueWarning(0, ana)).toBeNull()
  })

  it("says that nobody can call them", () => {
    expect(dueWarning(2, ana)).toEqual({
      title: "2 have a callback or follow-up due",
      text: "Nobody can call them until ana accepts.",
    })
    expect(dueWarning(1, null)).toEqual({
      title: "1 has a callback or follow-up due",
      text: "Nobody can call it until the receiver accepts.",
    })
  })
})

describe("after sending", () => {
  it("says how many leads wait for whom", () => {
    expect(sentText(92, "ana")).toBe("92 leads sent to ana. Waiting for an answer.")
    expect(sentText(1, "ana")).toBe("1 lead sent to ana. Waiting for an answer.")
  })

  it("labels a locked lead or list", () => {
    expect(sendingText("ana")).toBe("Sending to ana")
    expect(sendingText(null)).toBe("Being sent")
  })
})

describe("a transfer that waits", () => {
  it("counts the statuses in the order of the status list", () => {
    expect(statusCountsText({ call_later: 3, no_answer: 12, new: 1080 })).toBe(
      "1,080\u00a0New · 12\u00a0No\u00a0answer · 3\u00a0Call\u00a0later",
    )
  })

  it("leaves out statuses without leads", () => {
    expect(statusCountsText({ lost: 1, new: 0 })).toBe("1\u00a0Lost")
    expect(statusCountsText({})).toBe("")
  })
})

describe("after the answer", () => {
  it("says how many leads came or went back", () => {
    expect(acceptedText(95)).toBe("95 leads added")
    expect(acceptedText(1)).toBe("1 lead added")
    expect(cancelledText(95)).toBe("Transfer cancelled. The leads are yours again.")
    expect(cancelledText(1)).toBe("Transfer cancelled. The lead is yours again.")
  })

  it("says who ended it meanwhile", () => {
    expect(endedText("receiver", "cancelled", "ana")).toBe("ana cancelled this transfer.")
    expect(endedText("receiver", "accepted", "ana")).toBe("You already accepted this transfer.")
    expect(endedText("sender", "declined", "ana")).toBe("ana already declined this transfer.")
    expect(endedText("sender", "cancelled", "ana")).toBe("This transfer was already cancelled.")
  })
})
