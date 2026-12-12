import { describe, expect, it } from "vitest"

import type { LeadStatus, WebsiteKind } from "../status"
import {
  countLeft,
  freshRows,
  matchesFilters,
  mergeServerRows,
  patchRow,
  removeRows,
} from "./rows"

type TestRow = {
  id: string
  status: LeadStatus
  website_kind: WebsiteKind
  booking_url: string | null
}

const row = (id: string, change: Partial<TestRow> = {}): TestRow => ({
  id,
  status: "new",
  website_kind: "web",
  booking_url: null,
  ...change,
})
const ids = (state: { rows: readonly TestRow[] }) => state.rows.map((r) => r.id).join("")
const onlyNew = { statuses: ["new"] as const, sites: [] }

describe("patchRow", () => {
  it("changes the row in place and remembers it", () => {
    const state = patchRow(freshRows([row("a"), row("b")]), "b", { status: "lost" })
    expect(ids(state)).toBe("ab")
    expect(state.rows[1].status).toBe("lost")
    expect([...state.changed]).toEqual(["b"])
  })

  it("ignores a row that isn't on screen", () => {
    const state = freshRows([row("a")])
    expect(patchRow(state, "x", { status: "lost" })).toBe(state)
  })
})

describe("mergeServerRows", () => {
  it("keeps a changed row that left the filter in its place", () => {
    const state = patchRow(freshRows(["a", "b", "c"].map((id) => row(id))), "b", {
      status: "no_answer",
    })
    const merged = mergeServerRows(state, [row("a"), row("c"), row("d")])
    expect(ids(merged)).toBe("abcd")
    expect(merged.rows[1].status).toBe("no_answer")
  })

  it("takes the server's copy of a changed row, still in place", () => {
    const state = patchRow(freshRows([row("a"), row("b")]), "a", { status: "lost" })
    const merged = mergeServerRows(state, [row("b"), row("a", { status: "new" })])
    expect(ids(merged)).toBe("ab")
    expect(merged.rows[0].status).toBe("new")
  })

  it("drops unchanged rows the server no longer returns", () => {
    const merged = mergeServerRows(freshRows([row("a"), row("b")]), [row("b")])
    expect(ids(merged)).toBe("b")
  })

  it("stays one page long when rows move up from the next page", () => {
    const page = Array.from({ length: 50 }, (_, i) => row(`r${i}`))
    let state = freshRows(page)
    for (const id of ["r0", "r49"]) state = patchRow(state, id, { status: "lost" })
    const server = [...page.slice(1, 49), row("next1"), row("next2")]
    const merged = mergeServerRows(state, server)
    expect(merged.rows.map((r) => r.id)).toEqual(page.map((r) => r.id))
  })
})

describe("removeRows", () => {
  it("removes rows and forgets they were changed", () => {
    const state = patchRow(freshRows([row("a"), row("b")]), "a", { status: "lost" })
    const left = removeRows(state, new Set(["a"]))
    expect(ids(left)).toBe("b")
    expect(left.changed.size).toBe(0)
  })
})

describe("matchesFilters", () => {
  it("matches everything without filters", () => {
    expect(matchesFilters(row("a"), { statuses: [], sites: [] })).toBe(true)
  })

  it("matches Booking on the booking link too", () => {
    const withLink = row("a", { booking_url: "https://booksy.com/x" })
    expect(matchesFilters(withLink, { statuses: [], sites: ["booking"] })).toBe(true)
    expect(matchesFilters(withLink, { statuses: [], sites: ["none"] })).toBe(false)
    expect(matchesFilters(row("a"), { statuses: [], sites: ["booking"] })).toBe(false)
  })

  it("needs both the status and the website to match", () => {
    expect(matchesFilters(row("a"), { statuses: ["new"], sites: ["none"] })).toBe(false)
  })
})

describe("countLeft", () => {
  it("counts changed rows that no longer match", () => {
    let state = freshRows([row("a"), row("b"), row("c")])
    expect(countLeft(state, onlyNew)).toBe(0)
    state = patchRow(state, "a", { status: "lost" })
    state = patchRow(state, "b", { status: "new" })
    expect(countLeft(state, onlyNew)).toBe(1)
    // Undone: it matches again.
    expect(countLeft(patchRow(state, "a", { status: "new" }), onlyNew)).toBe(0)
  })
})
