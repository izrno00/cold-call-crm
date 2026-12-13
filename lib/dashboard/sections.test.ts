import { describe, expect, it } from "vitest"

import type { LeadStatus } from "../status"
import {
  buildSections,
  clockMovedLeads,
  freshLeads,
  holdFor,
  mergeLeads,
  patchWorkLead,
  sectionOf,
  unstale,
  type Holds,
} from "./sections"

const ZAGREB = "Europe/Zagreb"
const NOW = new Date("2026-12-14T10:00:00Z") // Monday, 11:00 in Zagreb

type Lead = {
  id: string
  status: LeadStatus
  callback_at: string | null
  follow_up_at: string | null
}

const callback = (id: string, at: string): Lead => ({
  id,
  status: "call_later",
  callback_at: at,
  follow_up_at: null,
})
const followUp = (id: string, at: string, status: LeadStatus = "demo_sent"): Lead => ({
  id,
  status,
  callback_at: null,
  follow_up_at: at,
})
const NO_ANSWER = { status: "no_answer", callback_at: null } as const
const none: ReadonlySet<string> = new Set()
const noHolds: Holds = new Map()

/** The ids in each list. */
function ids(leads: ReturnType<typeof freshLeads<Lead>>, holds = noHolds, now = NOW) {
  const sections = buildSections(leads, holds, now, ZAGREB)
  return {
    overdue: sections.overdue.map((lead) => lead.id),
    today: sections.today.map((lead) => lead.id),
    follow_up: sections.follow_up.map((lead) => lead.id),
  }
}

describe("sectionOf", () => {
  const of = (lead: Lead, zone = ZAGREB) => sectionOf(lead, NOW, zone)

  it("puts a passed callback under overdue, also one from earlier today", () => {
    expect(of(callback("a", "2026-12-14T09:59:00Z"))).toBe("overdue")
    expect(of(callback("a", "2026-12-01T09:00:00Z"))).toBe("overdue")
  })

  it("puts a callback under today until the user's midnight", () => {
    expect(of(callback("a", "2026-12-14T10:00:00Z"))).toBe("today")
    expect(of(callback("a", "2026-12-14T22:59:00Z"))).toBe("today")
    expect(of(callback("a", "2026-12-14T23:00:00Z"))).toBeNull()
    expect(of(callback("a", "2026-12-14T23:00:00Z"), "America/New_York")).toBe("today")
  })

  it("lists follow-ups from their due day, also after a No answer", () => {
    expect(of(followUp("a", "2026-12-13T23:00:00Z"))).toBe("follow_up") // due today
    expect(of(followUp("a", "2026-12-01T23:00:00Z", "no_answer"))).toBe("follow_up") // overdue
    expect(of(followUp("a", "2026-12-14T23:00:00Z"))).toBeNull() // tomorrow
  })

  it("leaves out leads with nothing to do", () => {
    expect(of({ id: "a", status: "new", callback_at: null, follow_up_at: null })).toBeNull()
    // An old time on a lead that moved on.
    expect(of({ ...callback("a", "2026-12-14T09:00:00Z"), status: "lost" })).toBeNull()
  })
})

describe("buildSections", () => {
  it("orders every list by time, then id", () => {
    const leads = freshLeads([
      callback("late", "2026-12-14T09:00:00+00:00"),
      callback("b", "2026-12-14T15:00:00.5+00:00"),
      callback("a", "2026-12-14T15:00:00.5+00:00"),
      callback("early", "2026-12-10T09:00:00+00:00"),
      callback("soon", "2026-12-14T11:00:00+00:00"),
      followUp("due", "2026-12-13T23:00:00Z"),
      followUp("overdue", "2026-12-09T23:00:00Z"),
    ])
    expect(ids(leads)).toEqual({
      overdue: ["early", "late"],
      today: ["soon", "a", "b"],
      follow_up: ["overdue", "due"],
    })
  })
})

describe("a lead that was just called", () => {
  const start = freshLeads([
    callback("a", "2026-12-10T09:00:00Z"),
    callback("b", "2026-12-11T09:00:00Z"),
    callback("c", "2026-12-12T09:00:00Z"),
  ])
  const holds: Holds = new Map([["b", holdFor(start.byId.get("b")!, NOW, ZAGREB)!]])
  const called = patchWorkLead(start, "b", NO_ANSWER)

  it("keeps its place with the new status, then leaves", () => {
    expect(ids(called, holds).overdue).toEqual(["a", "b", "c"])
    expect(called.byId.get("b")?.status).toBe("no_answer")
    expect(ids(called).overdue).toEqual(["a", "c"])
  })

  it("moves to another list when that is where it belongs", () => {
    const again = patchWorkLead(start, "b", { callback_at: "2026-12-14T16:00:00Z" })
    expect(ids(again, holds)).toMatchObject({ overdue: ["a", "b", "c"], today: [] })
    expect(ids(again)).toMatchObject({ overdue: ["a", "c"], today: ["b"] })
  })

  it("stays while held, even if the server no longer returns it", () => {
    const server = [callback("a", "2026-12-10T09:00:00Z"), callback("c", "2026-12-12T09:00:00Z")]
    const merged = mergeLeads(called, server, { keep: new Set(["b"]), saving: none })
    expect(ids(merged, holds).overdue).toEqual(["a", "b", "c"])
    expect(ids(merged).overdue).toEqual(["a", "c"])
  })

  it("is an ordinary item again after Undo, before the server returns it", () => {
    const server = [callback("a", "2026-12-10T09:00:00Z"), callback("c", "2026-12-12T09:00:00Z")]
    const merged = mergeLeads(called, server, { keep: new Set(["b"]), saving: none })
    const undone = unstale(patchWorkLead(merged, "b", start.byId.get("b")!), "b")
    expect(ids(undone).overdue).toEqual(["a", "b", "c"])
  })

  it("isn't held when it was in no list", () => {
    expect(holdFor(callback("a", "2026-12-20T09:00:00Z"), NOW, ZAGREB)).toBeNull()
  })
})

describe("mergeLeads", () => {
  const start = freshLeads([
    callback("a", "2026-12-10T09:00:00Z"),
    callback("b", "2026-12-11T09:00:00Z"),
  ])

  it("takes the server's copy and drops what it no longer returns", () => {
    const merged = mergeLeads(start, [callback("a", "2026-12-14T15:00:00Z")], {
      keep: new Set(["a"]),
      saving: none,
    })
    expect(ids(merged)).toEqual({ overdue: [], today: ["a"], follow_up: [] })
    expect(merged.byId.has("b")).toBe(false)
  })

  it("keeps the lead open in the panel, but not in the lists", () => {
    const merged = mergeLeads(start, [], { keep: new Set(["b"]), saving: none })
    expect([...merged.byId.keys()]).toEqual(["b"])
    expect(ids(merged).overdue).toEqual([])
    // It comes back when the server returns it again.
    const again = mergeLeads(merged, [callback("b", "2026-12-11T09:00:00Z")], {
      keep: none,
      saving: none,
    })
    expect(ids(again).overdue).toEqual(["b"])
  })

  it("keeps a status that is still being saved", () => {
    const picked = patchWorkLead(start, "a", NO_ANSWER)
    const merged = mergeLeads(picked, [callback("a", "2026-12-10T09:00:00Z")], {
      keep: none,
      saving: new Set(["a"]),
    })
    expect(merged.byId.get("a")?.status).toBe("no_answer")
  })
})

describe("patchWorkLead", () => {
  it("ignores a lead that isn't here", () => {
    const start = freshLeads([callback("a", "2026-12-10T09:00:00Z")])
    expect(patchWorkLead(start, "x", NO_ANSWER)).toBe(start)
  })
})

describe("clockMovedLeads", () => {
  const leads = [callback("a", "2026-12-14T10:30:00Z"), callback("b", "2026-12-16T10:30:00Z")]
  const moved = (before: string, now: string) =>
    clockMovedLeads(leads, new Date(before), new Date(now), ZAGREB)

  it("is true when a callback's time passes", () => {
    expect(moved("2026-12-14T10:29:00Z", "2026-12-14T10:30:00Z")).toBe(false)
    expect(moved("2026-12-14T10:30:00Z", "2026-12-14T10:31:00Z")).toBe(true)
    expect(moved("2026-12-14T10:31:00Z", "2026-12-14T10:32:00Z")).toBe(false)
  })

  it("is true on a new day in the user's timezone, also without leads", () => {
    const before = new Date("2026-12-14T22:59:00Z")
    const after = new Date("2026-12-14T23:00:00Z")
    expect(clockMovedLeads([], before, after, ZAGREB)).toBe(true)
    expect(clockMovedLeads([], before, after, "UTC")).toBe(false)
  })
})
