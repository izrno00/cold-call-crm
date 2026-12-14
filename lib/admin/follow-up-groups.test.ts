import { describe, expect, it } from "vitest"

import { followUpGroups, followUpSummary } from "./follow-up-groups"

const ADMIN = { id: "admin", username: "zoe", timezone: "Europe/Zagreb" }
const ANA = { id: "ana", username: "ana", timezone: "Europe/Zagreb" }
const BEN = { id: "ben", username: "Ben", timezone: "America/New_York" }

const lead = (id: string, follow_up_at: string | null, owner = ANA) => ({ id, follow_up_at, owner })
const groupsAt = (iso: string, leads: ReturnType<typeof lead>[]) =>
  followUpGroups(leads, new Date(iso), ADMIN.id)
const NOW = "2026-12-14T10:00:00Z"

describe("followUpGroups", () => {
  it("puts the admin first, then the others by username", () => {
    const due = "2026-12-13T23:00:00Z"
    const groups = groupsAt(NOW, [lead("1", due, BEN), lead("2", due, ADMIN), lead("3", due, ANA)])
    expect(groups.map((group) => group.owner.username)).toEqual(["zoe", "ana", "Ben"])
  })

  it("orders a group overdue, due, upcoming, then by due date, and counts each", () => {
    const [group] = groupsAt(NOW, [
      lead("upcoming", "2026-12-15T23:00:00Z"),
      lead("due today", "2026-12-13T23:00:00Z"),
      lead("overdue", "2026-12-10T23:00:00Z"),
      lead("due since Saturday", "2026-12-11T23:00:00Z"),
      lead("long overdue", "2026-11-30T23:00:00Z"),
    ])
    expect(group.rows.map((row) => [row.lead.id, row.state])).toEqual([
      ["long overdue", "overdue"],
      ["overdue", "overdue"],
      ["due since Saturday", "due"],
      ["due today", "due"],
      ["upcoming", "upcoming"],
    ])
    expect(group.counts).toEqual({ overdue: 2, due: 2, upcoming: 1 })
  })

  it("keeps a fixed order for the same due day", () => {
    const due = "2026-12-13T23:00:00Z"
    const [group] = groupsAt(NOW, [lead("b", due), lead("a", due)])
    expect(group.rows.map((row) => row.lead.id)).toEqual(["a", "b"])
  })

  it("leaves out leads without an open follow-up, and people without any", () => {
    expect(groupsAt(NOW, [lead("1", null)])).toEqual([])
  })

  it("follows each owner's own calendar", () => {
    // Both are due on Wednesday 16 Dec, which starts 6 hours later in New York.
    const leads = [
      lead("zagreb", "2026-12-15T23:00:00Z", ANA),
      lead("new york", "2026-12-16T05:00:00Z", BEN),
    ]
    const states = (iso: string) => groupsAt(iso, leads).map((group) => group.rows[0].state)

    // The start of the due day.
    expect(states("2026-12-15T22:59:00Z")).toEqual(["upcoming", "upcoming"])
    expect(states("2026-12-15T23:00:00Z")).toEqual(["due", "upcoming"])
    expect(states("2026-12-16T04:59:00Z")).toEqual(["due", "upcoming"])
    expect(states("2026-12-16T05:00:00Z")).toEqual(["due", "due"])
    // The start of Saturday, three days later.
    expect(states("2026-12-18T22:59:00Z")).toEqual(["due", "due"])
    expect(states("2026-12-18T23:00:00Z")).toEqual(["overdue", "due"])
    expect(states("2026-12-19T04:59:00Z")).toEqual(["overdue", "due"])
    expect(states("2026-12-19T05:00:00Z")).toEqual(["overdue", "overdue"])
  })
})

describe("followUpSummary", () => {
  it("names only what there is", () => {
    expect(followUpSummary({ overdue: 2, due: 3, upcoming: 1 })).toBe("2 overdue · 3 due · 1 upcoming")
    expect(followUpSummary({ overdue: 0, due: 0, upcoming: 4 })).toBe("4 upcoming")
  })
})
