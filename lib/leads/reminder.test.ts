import { describe, expect, it } from "vitest"

import { callbackTime, followUpState, isDemoStillOpen, leadReminder } from "./reminder"

const ZAGREB = "Europe/Zagreb"
const NOW = new Date("2026-12-14T10:00:00Z") // Monday, 11:00 in Zagreb
const callback = (iso: string | null, status: "call_later" | "no_answer" = "call_later") =>
  leadReminder({ status, callback_at: iso, follow_up_at: null }, NOW, ZAGREB)

describe("leadReminder: callbacks", () => {
  it("shows the day and time", () => {
    expect(callback("2026-12-16T13:30:00Z")).toEqual({
      state: "upcoming",
      text: "Callback 16 Dec, 14:30",
    })
    expect(callback("2027-01-04T08:05:00Z")?.text).toBe("Callback 4 Jan, 09:05")
  })

  it("says today until the end of the user's day", () => {
    expect(callback("2026-12-14T13:30:00Z")).toEqual({
      state: "today",
      text: "Callback today 14:30",
    })
    expect(callback("2026-12-14T22:59:00Z")?.text).toBe("Callback today 23:59")
    // 23:00 UTC is already Tuesday in Zagreb.
    expect(callback("2026-12-14T23:00:00Z")?.text).toBe("Callback 15 Dec, 00:00")
  })

  it("uses the user's timezone", () => {
    expect(
      leadReminder(
        { status: "call_later", callback_at: "2026-12-14T23:00:00Z", follow_up_at: null },
        NOW,
        "America/New_York",
      )?.text,
    ).toBe("Callback today 18:00")
  })

  it("is overdue once the time has passed", () => {
    expect(callback("2026-12-14T10:00:00Z")?.state).toBe("today")
    expect(callback("2026-12-14T09:59:59Z")).toEqual({
      state: "overdue",
      text: "Callback overdue",
    })
  })

  it("is nothing for other statuses or without a time", () => {
    expect(callback("2026-12-14T13:30:00Z", "no_answer")).toBeNull()
    expect(callback(null)).toBeNull()
  })
})

describe("followUpState", () => {
  // Demo sent on Monday 14 Dec: due from the start of Wednesday 16 Dec.
  const due = "2026-12-15T23:00:00Z"
  const at = (iso: string, followUpAt = due, timeZone = ZAGREB) =>
    followUpState(followUpAt, new Date(iso), timeZone)

  it("is upcoming until the due day starts", () => {
    expect(at("2026-12-14T10:00:00Z")).toBe("upcoming")
    expect(at("2026-12-15T22:59:00Z")).toBe("upcoming") // Tue 23:59
  })

  it("is due for 3 calendar days", () => {
    expect(at("2026-12-15T23:00:00Z")).toBe("due") // Wed 00:00
    expect(at("2026-12-17T10:00:00Z")).toBe("due") // Thu
    expect(at("2026-12-18T22:59:00Z")).toBe("due") // Fri 23:59
  })

  it("is overdue from the day after", () => {
    expect(at("2026-12-18T23:00:00Z")).toBe("overdue") // Sat 00:00
    expect(at("2027-02-01T10:00:00Z")).toBe("overdue")
  })

  it("counts days, not 72 hours, when the clocks go forward", () => {
    // Due Sat 28 Mar 2026 (00:00 is UTC+1); overdue from Tue 31 Mar 00:00 (UTC+2).
    const spring = "2026-03-27T23:00:00Z"
    expect(at("2026-03-30T21:59:00Z", spring)).toBe("due")
    expect(at("2026-03-30T22:00:00Z", spring)).toBe("overdue") // 71 hours later
  })

  it("counts days, not 72 hours, when the clocks go back", () => {
    // Due Sat 24 Oct 2026 (00:00 is UTC+2); overdue from Tue 27 Oct 00:00 (UTC+1).
    const autumn = "2026-10-23T22:00:00Z"
    expect(at("2026-10-26T22:59:00Z", autumn)).toBe("due") // 72 hours have passed
    expect(at("2026-10-26T23:00:00Z", autumn)).toBe("overdue")
  })

  it("uses the given timezone", () => {
    const newYork = "2026-12-16T05:00:00Z" // Wed 00:00 in New York
    expect(at("2026-12-19T04:59:00Z", newYork, "America/New_York")).toBe("due")
    expect(at("2026-12-19T05:00:00Z", newYork, "America/New_York")).toBe("overdue")
  })
})

describe("leadReminder: follow-ups", () => {
  const followUp = (iso: string, status: "demo_sent" | "no_answer" = "demo_sent") =>
    leadReminder({ status, callback_at: null, follow_up_at: iso }, NOW, ZAGREB)

  it("shows the due day, then due, then overdue", () => {
    expect(followUp("2026-12-15T23:00:00Z")).toEqual({
      state: "upcoming",
      text: "Follow-up 16 Dec",
    })
    expect(followUp("2026-12-13T23:00:00Z")).toEqual({ state: "due", text: "Follow-up due" })
    expect(followUp("2026-12-10T23:00:00Z")).toEqual({
      state: "overdue",
      text: "Follow-up overdue",
    })
  })

  it("stays after a No answer", () => {
    expect(followUp("2026-12-14T23:00:00Z", "no_answer")?.text).toBe("Follow-up 15 Dec")
  })
})

describe("isDemoStillOpen", () => {
  it("is only for an open follow-up under another status", () => {
    const follow_up_at = "2026-12-15T23:00:00Z"
    expect(isDemoStillOpen({ status: "no_answer", follow_up_at })).toBe(true)
    expect(isDemoStillOpen({ status: "demo_sent", follow_up_at })).toBe(false)
    expect(isDemoStillOpen({ status: "no_answer", follow_up_at: null })).toBe(false)
  })
})

describe("callbackTime", () => {
  it("names the day unless it is today for the user", () => {
    expect(callbackTime("2026-12-14T08:05:00Z", NOW, ZAGREB)).toBe("Today 09:05")
    expect(callbackTime("2026-12-12T13:30:00Z", NOW, ZAGREB)).toBe("12 Dec, 14:30")
    // Still Sunday evening in New York.
    expect(callbackTime("2026-12-14T03:00:00Z", NOW, "America/New_York")).toBe("13 Dec, 22:00")
  })
})
