import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import { describe, expect, it } from "vitest"

import { findInFileDuplicates } from "./dedupe"
import { mapRow, type MappedRow } from "./map-row"
import { readCsvFile, type ParsedRow } from "./read"

/** The Outscraper sample exports in docs/samples (61 rows, 63 columns). */
function load(file: string): { rows: ParsedRow[]; mapped: MappedRow[] } {
  const path = fileURLToPath(new URL(`../../docs/samples/${file}`, import.meta.url))
  const result = readCsvFile(readFileSync(path))
  if (!result.ok) throw new Error(`${file}: ${result.error.kind}`)
  return {
    rows: result.rows,
    mapped: result.rows.map((r) => mapRow(r.data, r.rowNumber)),
  }
}

const raw = load("outscraper-raw.csv")
const resaved = load("outscraper-excel-resaved.csv")

const byCompany = (name: string) => {
  const found = raw.mapped.filter((m) => m.draft.company.startsWith(name))
  expect(found.length).toBeGreaterThan(0)
  return found
}

describe("Outscraper sample (raw)", () => {
  it("has 61 rows numbered from 2", () => {
    expect(raw.rows).toHaveLength(61)
    expect(raw.rows[0].rowNumber).toBe(2)
    expect(raw.rows[60].rowNumber).toBe(62)
  })

  it("skips the 2 closed businesses and nothing else", () => {
    const skipped = raw.mapped.filter((m) => m.skip)
    expect(skipped.map((m) => [m.draft.rowNumber, m.skip, m.closed])).toEqual([
      [40, "closed", "temporarily"],
      [62, "closed", "temporarily"],
    ])
  })

  it("normalizes every phone", () => {
    expect(raw.mapped.every((m) => m.draft.phone_normalized?.startsWith("+385"))).toBe(true)
  })

  it("finds the one in-file phone duplicate (GT Detailing)", () => {
    const importable = raw.mapped.filter((m) => !m.skip).map((m) => m.draft)
    const duplicates = findInFileDuplicates(importable)
    expect([...duplicates]).toEqual([[9, { of: 2, by: "phone" }]])
    const [first, second] = byCompany("GT Detailing Osijek")
    expect(first.draft.place_id).not.toBe(second.draft.place_id)
    // 61 rows · 58 to import · 1 duplicate · 2 closed
    expect(importable.length - duplicates.size).toBe(58)
  })

  it("classifies websites: 21 Web, 9 Social, 31 None", () => {
    const counts: Record<string, number> = {}
    for (const m of raw.mapped) {
      counts[m.draft.website_kind] = (counts[m.draft.website_kind] ?? 0) + 1
    }
    expect(counts).toEqual({ web: 21, social: 9, none: 31 })
  })

  it("copies social links to the Facebook/Instagram fields", () => {
    const social = raw.mapped.filter((m) => m.draft.website_kind === "social")
    expect(social.every((m) => m.draft.facebook_url ?? m.draft.instagram_url)).toBe(true)
    expect(social.filter((m) => m.draft.facebook_url)).toHaveLength(6)
    expect(social.filter((m) => m.draft.instagram_url)).toHaveLength(3)
  })

  it("the mojkvart.hr directory row → none", () => {
    const [wb] = byCompany("WB detailing")
    expect(wb.draft.website_kind).toBe("none")
    expect(new URL(wb.draft.website_url!).hostname).toBe("www.mojkvart.hr")
    expect(wb.draft.website_domain).toBeNull()
  })

  it("the site builder subdomain → web", () => {
    const [d] = byCompany("DetailingcarsĆatić")
    expect(d.draft.website_kind).toBe("web")
    expect(d.draft.website_domain).toBe("detailingcarscatic.mydurable.com")
  })

  it("decodes the double-encoded Facebook URL", () => {
    const [matic] = byCompany("MATIC AUTOPRAONICA")
    expect(matic.draft.website_kind).toBe("social")
    expect(decodeURI(matic.draft.facebook_url!)).toBe(
      "http://facebook.com/Matić servis za čišćenje tepiha namještaja i automobila",
    )
  })

  it("decodes encoded queries and drops tracking params", () => {
    const [mk] = byCompany("M-K Auto Detailing")
    expect(mk.draft.facebook_url).toBe(
      "https://www.facebook.com/profile.php?id=100089878215652",
    )
    const [fix] = byCompany("Fix&Clean")
    expect(fix.draft.instagram_url).toBe("https://www.instagram.com/fixcleanobrtzausluge")
  })

  it("reads decimal-comma ratings", () => {
    const [kockica] = byCompany("Autopraonica & Tepih servis")
    expect(kockica.draft.google_rating).toBe(4.2)
    expect(kockica.draft.google_reviews).toBe(183)
    const [gt] = byCompany("GT Detailing Osijek")
    expect(gt.draft.google_rating).toBe(5)
  })

  it("parses working hours, including 4-8PM and Open 24 hours", () => {
    const withHours = raw.mapped.filter((m) => m.draft.working_hours)
    expect(withHours).toHaveLength(51)

    const evening = raw.mapped.find((m) =>
      m.draft.working_hours?.mon.some(([start]) => start === "16:00"),
    )
    expect(evening?.draft.working_hours).toEqual({
      mon: [["16:00", "20:00"]],
      tue: [["16:00", "20:00"]],
      wed: [["16:00", "20:00"]],
      thu: [["16:00", "20:00"]],
      fri: [["16:00", "20:00"]],
      sat: [["08:00", "12:00"]],
      sun: [],
    })

    const allDay = withHours.filter((m) =>
      m.draft.working_hours!.mon.some(([s, e]) => s === "00:00" && e === "24:00"),
    )
    expect(allDay.length).toBeGreaterThan(0)
  })

  it("matches the CSV-compatible hours column wherever both exist", () => {
    for (const row of raw.rows) {
      if (!row.data.working_hours || !row.data.working_hours_csv_compatible) continue
      const fromJson = mapRow(row.data, row.rowNumber).draft.working_hours
      const fromCsv = mapRow(
        { ...row.data, working_hours: undefined },
        row.rowNumber,
      ).draft.working_hours
      expect(fromCsv).toEqual(fromJson)
    }
  })
})

describe("Outscraper sample (re-saved in Excel)", () => {
  it("produces the same drafts as the raw export", () => {
    expect(resaved.mapped).toEqual(raw.mapped)
  })
})
