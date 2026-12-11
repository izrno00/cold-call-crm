import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import { describe, expect, it } from "vitest"

import {
  analyzeRows,
  applyTeamMatches,
  autoSkipLabel,
  canImport,
  countImport,
  duplicateLookupKeys,
  resolveImport,
  skipReasonLabel,
  type AnalyzedRow,
  type RowDecision,
} from "./import-plan"
import { readCsvFile, type ParsedRow } from "./read"

function loadSample(file: string): ParsedRow[] {
  const path = fileURLToPath(new URL(`../../docs/samples/${file}`, import.meta.url))
  const result = readCsvFile(readFileSync(path))
  if (!result.ok) throw new Error(`${file}: ${result.error.kind}`)
  return result.rows
}

const sample = analyzeRows(loadSample("outscraper-raw.csv"))
const byRow = (rows: AnalyzedRow[], n: number) => rows.find((r) => r.rowNumber === n)!

function row(rowNumber: number, data: ParsedRow["data"]): ParsedRow {
  return { rowNumber, data }
}

describe("analyzeRows on the sample", () => {
  it("skips 2 closed rows and 1 in-file duplicate; 58 to import", () => {
    const autos = sample.filter((r) => r.auto)
    expect(autos.map((r) => [r.rowNumber, r.auto])).toEqual([
      [9, { reason: "duplicate", inFileOf: 2 }],
      [40, { reason: "closed", closed: "temporarily" }],
      [62, { reason: "closed", closed: "temporarily" }],
    ])
    const counts = countImport(sample.length, resolveImport(sample, new Map()))
    expect(counts).toEqual({
      total: 61,
      toImport: 58,
      duplicate: 1,
      closed: 2,
      noPhone: 0,
      noName: 0,
      unticked: 0,
    })
  })

  it("labels the skip reasons", () => {
    expect(autoSkipLabel(byRow(sample, 9))).toBe("Duplicate in this file (row 2)")
    expect(autoSkipLabel(byRow(sample, 40))).toBe("Closed temporarily")
    expect(autoSkipLabel(byRow(sample, 2))).toBeNull()
  })

  it("looks up keys of every row except closed/invalid ones", () => {
    const { placeIds, phones } = duplicateLookupKeys(sample)
    // 59 rows that aren't closed; GT Detailing's two rows share a phone.
    expect(placeIds).toHaveLength(59)
    expect(phones).toHaveLength(58)
    expect(placeIds).not.toContain(byRow(sample, 40).draft.place_id)
  })
})

describe("applyTeamMatches", () => {
  const rows = analyzeRows([
    row(2, { name: "A", phone: "+385 91 111 1111", place_id: "p1" }),
    row(3, { name: "B", phone: "+385 91 222 2222", place_id: "p2" }),
    row(4, { name: "C", phone: "+385 91 222 2222", place_id: "p3" }),
    row(5, { name: "D", phone: "+385 91 333 3333", business_status: "CLOSED_TEMPORARILY" }),
    row(6, { name: "E", phone: "+385 91 444 4444", place_id: "p6" }),
  ])

  const matched = applyTeamMatches(rows, [
    { key: "p1", kind: "place_id", list_name: "Osijek salons", owner_username: "ana" },
    { key: "+385911111111", kind: "phone", list_name: "Other", owner_username: "ana" },
    { key: "+385912222222", kind: "phone", list_name: "Barbers", owner_username: "ivan" },
    { key: "+385913333333", kind: "phone", list_name: "Closed ones", owner_username: "ivan" },
  ])

  it("prefers the place ID match over the phone", () => {
    expect(byRow(matched, 2).auto).toEqual({
      reason: "duplicate",
      match: { list: "Osijek salons", username: "ana" },
    })
  })

  it("a team match wins over an in-file duplicate", () => {
    expect(byRow(rows, 4).auto).toEqual({ reason: "duplicate", inFileOf: 3 })
    expect(byRow(matched, 4).auto).toEqual({
      reason: "duplicate",
      match: { list: "Barbers", username: "ivan" },
    })
  })

  it("leaves closed rows and unmatched rows alone", () => {
    expect(byRow(matched, 5).auto?.reason).toBe("closed")
    expect(byRow(matched, 6).auto).toBeNull()
  })

  it("labels a team duplicate, and 'you' for the user's own list", () => {
    expect(autoSkipLabel(byRow(matched, 3))).toBe("Duplicate · in Barbers of ivan")
    expect(autoSkipLabel(byRow(matched, 3), "ivan")).toBe("Duplicate · in Barbers of you")
  })
})

describe("resolveImport", () => {
  const rows = analyzeRows([
    row(2, { name: "A", phone: "+385 91 111 1111" }),
    row(3, { name: "", phone: "+385 91 222 2222" }),
    row(4, { name: "C" }),
    row(5, { name: "D", phone: "+385 91 333 3333", business_status: "CLOSED_PERMANENTLY" }),
    row(6, { name: "E", phone: "+385 91 444 4444" }),
    row(7, { name: "F", phone: "+385 91 111 1111" }),
  ])
  const d = (entries: [number, RowDecision][]) => new Map(entries)

  it("by default imports only rows without an automatic skip", () => {
    const plan = resolveImport(rows, new Map())
    expect(plan.drafts.map((r) => r.rowNumber)).toEqual([2, 6])
    expect(plan.skipped.map((s) => [s.row, s.reason, s.match])).toEqual([
      [3, "no_name", undefined],
      [4, "no_phone", undefined],
      [5, "closed", undefined],
      [7, "duplicate", { row: 2 }],
    ])
    expect(skipReasonLabel(plan.skipped[2])).toBe("Closed permanently")
  })

  it("imports skipped rows ticked back in, except a row with no name", () => {
    expect(canImport(byRow(rows, 3))).toBe(false)
    const plan = resolveImport(
      rows,
      d([
        [3, { include: true, override: true }],
        [4, { include: true, override: true }],
        [5, { include: true, override: true }],
        [7, { include: true, override: true }],
      ])
    )
    expect(plan.drafts.map((r) => r.rowNumber)).toEqual([2, 4, 5, 6, 7])
    expect(plan.skipped.map((s) => s.row)).toEqual([3])
  })

  it("skips unticked rows as 'unticked' and keeps their data", () => {
    const plan = resolveImport(rows, d([[6, { include: false, override: false }]]))
    const unticked = plan.skipped.find((s) => s.row === 6)!
    expect(unticked.reason).toBe("unticked")
    expect(unticked.data).toEqual({ name: "E", phone: "+385 91 444 4444" })
    expect(countImport(6, plan)).toMatchObject({ toImport: 1, unticked: 1, duplicate: 1 })
  })

  it("skips a ticked row that became a duplicate after the preview", () => {
    // The preview saw row 6 as clean (no override); the server now finds it.
    const now = applyTeamMatches(rows, [
      { key: "+385914444444", kind: "phone", list_name: "New list", owner_username: "ana" },
    ])
    const plan = resolveImport(now, d([[6, { include: true, override: false }]]))
    expect(plan.drafts.map((r) => r.rowNumber)).toEqual([2])
    expect(plan.skipped.find((s) => s.row === 6)).toMatchObject({
      reason: "duplicate",
      match: { list: "New list", username: "ana" },
    })
  })
})
