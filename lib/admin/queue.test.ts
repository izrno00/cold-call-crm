import { describe, expect, it } from "vitest"

import type { LeadStatus } from "../status"
import { parseQueueTab, QUEUE_TABS, queueRows, queueSearch, waitingSince } from "./queue"

const lead = (id: string, day: number, more: Partial<Row> = {}): Row => ({
  id,
  status: "demo_awaiting",
  status_changed_at: `2026-12-${String(day).padStart(2, "0")}T10:00:00+00:00`,
  demo_sent_at: null,
  follow_up_at: null,
  ...more,
})
type Row = {
  id: string
  status: LeadStatus
  status_changed_at: string | null
  demo_sent_at: string | null
  follow_up_at: string | null
}
const NONE = new Map()
const ids = (rows: Row[]) => rows.map((row) => row.id)

describe("the tab in the URL", () => {
  it("reads back what it writes, without the default", () => {
    expect(queueSearch("demo_awaiting")).toBe("")
    for (const tab of QUEUE_TABS) {
      const params = Object.fromEntries(new URLSearchParams(queueSearch(tab)))
      expect(parseQueueTab(params.tab)).toBe(tab)
    }
  })

  it("falls back to Demo awaiting", () => {
    expect(parseQueueTab(undefined)).toBe("demo_awaiting")
    expect(parseQueueTab("sold")).toBe("demo_awaiting")
    expect(parseQueueTab(["pending_payment", "x"])).toBe("pending_payment")
  })
})

describe("waitingSince", () => {
  it("is the status change, or the last time the demo was sent", () => {
    const sent = lead("a", 9, { status: "no_answer", demo_sent_at: "2026-12-05T10:00:00+00:00" })
    expect(waitingSince(sent, "demo_awaiting")).toBe(sent.status_changed_at)
    expect(waitingSince(sent, "demo_sent")).toBe("2026-12-05T10:00:00+00:00")
  })
})

describe("queueRows", () => {
  it("shows the oldest first", () => {
    const rows = [lead("new", 12), lead("old", 3), lead("mid", 8)]
    expect(ids(queueRows(rows, NONE, "demo_awaiting"))).toEqual(["old", "mid", "new"])
  })

  it("keeps a follow-up that had no answer, ordered by when the demo was sent", () => {
    const rows = [
      lead("sent", 8, { status: "demo_sent", demo_sent_at: "2026-12-08T10:00:00Z", follow_up_at: "2026-12-09T23:00:00Z" }),
      lead("no answer", 11, { status: "no_answer", demo_sent_at: "2026-12-07T10:00:00Z", follow_up_at: "2026-12-11T23:00:00Z" }),
      lead("closed", 6, { status: "no_answer", demo_sent_at: "2026-12-02T10:00:00Z" }),
    ]
    expect(ids(queueRows(rows, NONE, "demo_sent"))).toEqual(["no answer", "sent"])
  })

  it("drops a lead that was just handled, until the server has a newer copy", () => {
    const rows = [lead("a", 3), lead("b", 5)]
    const saved = new Map([
      ["a", { replaces: rows[0].status_changed_at, patch: { status: "lost" as const } }],
    ])
    expect(ids(queueRows(rows, saved, "demo_awaiting"))).toEqual(["b"])
    // The caller has set Demo awaiting again since.
    expect(ids(queueRows([lead("a", 12), rows[1]], saved, "demo_awaiting"))).toEqual(["b", "a"])
  })

  it("moves a lead whose demo was sent again to the end", () => {
    const sent = (id: string, day: number) =>
      lead(id, day, {
        status: "demo_sent",
        demo_sent_at: `2026-12-0${day}T10:00:00Z`,
        follow_up_at: "2026-12-12T23:00:00Z",
      })
    const rows = [sent("a", 3), sent("b", 5)]
    const saved = new Map([
      ["a", { replaces: rows[0].status_changed_at, patch: { demo_sent_at: "2026-12-13T10:00:00Z" } }],
    ])
    expect(ids(queueRows(rows, saved, "demo_sent"))).toEqual(["b", "a"])
  })
})
