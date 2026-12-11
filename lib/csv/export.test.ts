import { describe, expect, it } from "vitest"

import {
  asciiFileName,
  buildExportCsv,
  contentDisposition,
  EXPORT_COLUMNS,
  exportFileName,
  formatLocalDate,
  formatLocalDateTime,
  leadToExportRow,
  safeFileName,
  type ExportLead,
} from "./export"
import { mapRow } from "./map-row"
import { decodeCsvBytes, parseCsv } from "./read"

const hours = {
  mon: [["09:00", "17:00"]],
  tue: [],
  wed: [],
  thu: [],
  fri: [],
  sat: [["00:00", "24:00"]],
  sun: [],
}

function lead(overrides: Partial<ExportLead> = {}): ExportLead {
  return {
    company: "Salon Čarobnica",
    phone: "+385 99 783 8140",
    website_url: "https://salon.hr/",
    booking_url: "https://zoyya.com/salon",
    type: "Hair salon",
    city: "Đakovo",
    country: "Croatia",
    google_url: "https://www.google.com/maps/place/?q=place_id:ChIJ1",
    place_id: "ChIJ1",
    working_hours: hours,
    google_rating: 4.2,
    google_reviews: 82,
    owner_name: "Ana Anić",
    email: "ana@salon.hr",
    facebook_url: "https://facebook.com/salon",
    instagram_url: null,
    status: "call_later",
    notes: "Call after 3; ask for Ana",
    call_count: 2,
    callback_at: "2026-12-11T13:30:00Z",
    demo_link: null,
    agreed_price: 1250.5,
    ...overrides,
  }
}

describe("formatLocalDateTime", () => {
  it("formats in the user's timezone, 24-hour", () => {
    expect(formatLocalDateTime("2026-12-11T13:30:00Z", "Europe/Zagreb")).toBe(
      "2026-12-11 14:30",
    )
    // Summer time (UTC+2) and a date change.
    expect(formatLocalDateTime("2026-07-01T22:05:00Z", "Europe/Zagreb")).toBe(
      "2026-07-02 00:05",
    )
    expect(formatLocalDateTime("2026-12-11T13:30:00Z", "America/New_York")).toBe(
      "2026-12-11 08:30",
    )
  })

  it("keeps null and rejects garbage", () => {
    expect(formatLocalDateTime(null, "Europe/Zagreb")).toBeNull()
    expect(formatLocalDateTime("nope", "Europe/Zagreb")).toBeNull()
  })

  it("formats the date for file names", () => {
    expect(formatLocalDate(new Date("2026-12-11T23:30:00Z"), "Europe/Zagreb")).toBe(
      "2026-12-12",
    )
  })
})

describe("leadToExportRow", () => {
  it("maps leads to template + export columns", () => {
    const row = leadToExportRow(lead(), "Europe/Zagreb")
    expect(Object.keys(row)).toEqual([...EXPORT_COLUMNS])
    expect(row).toMatchObject({
      name: "Salon Čarobnica",
      website: "https://salon.hr/",
      booking_appointment_link: "https://zoyya.com/salon",
      location_link: "https://www.google.com/maps/place/?q=place_id:ChIJ1",
      rating: 4.2,
      reviews: 82,
      facebook: "https://facebook.com/salon",
      status: "Call later",
      callback_at: "2026-12-11 14:30",
      country_code: null,
      business_status: null,
    })
  })
})

describe("buildExportCsv", () => {
  it("writes labels, decimal commas and JSON hours", () => {
    const csv = buildExportCsv([{ name: "A", leads: [lead()] }], "Europe/Zagreb")
    const [header, line] = csv.slice(1).split("\r\n")
    expect(header).toBe(EXPORT_COLUMNS.join(";"))
    expect(line).toContain(";4,2;82;")
    expect(line).toContain(";Call later;")
    expect(line).toContain(";2;2026-12-11 14:30;;1250,5")
    expect(line).toContain('"{""mon"":[[""09:00"",""17:00""]]')
    expect(line).toContain('"Call after 3; ask for Ana"')
  })

  it("adds a leading list column for several lists", () => {
    const csv = buildExportCsv(
      [
        { name: "Osijek; salons", leads: [lead()] },
        { name: "Zagreb", leads: [lead({ company: "B" }), lead({ company: "C" })] },
      ],
      "Europe/Zagreb",
    )
    const lines = csv.slice(1).trimEnd().split("\r\n")
    expect(lines).toHaveLength(4)
    expect(lines[0].startsWith("list;name;phone;")).toBe(true)
    expect(lines[1].startsWith('"Osijek; salons";Salon Čarobnica;')).toBe(true)
    expect(lines[3].startsWith("Zagreb;C;")).toBe(true)
  })

  it("writes only the header for an empty list", () => {
    expect(buildExportCsv([{ name: "A", leads: [] }], "UTC")).toBe(
      `﻿${EXPORT_COLUMNS.join(";")}\r\n`,
    )
  })

  it("re-imports to the same lead fields", () => {
    const csv = buildExportCsv([{ name: "A", leads: [lead()] }], "Europe/Zagreb")
    const text = decodeCsvBytes(new TextEncoder().encode(csv))!
    const parsed = parseCsv(text)
    if (!parsed.ok) throw new Error(parsed.error.kind)
    const { draft, skip } = mapRow(parsed.rows[0].data, 2)
    expect(skip).toBeNull()
    expect(draft).toMatchObject({
      company: "Salon Čarobnica",
      phone: "+385 99 783 8140",
      phone_normalized: "+385997838140",
      website_kind: "web",
      website_url: "https://salon.hr/",
      website_domain: "salon.hr",
      booking_url: "https://zoyya.com/salon",
      city: "Đakovo",
      google_url: "https://www.google.com/maps/place/?q=place_id:ChIJ1",
      place_id: "ChIJ1",
      owner_name: "Ana Anić",
      email: "ana@salon.hr",
      facebook_url: "https://facebook.com/salon",
      working_hours: hours,
      google_rating: 4.2,
      google_reviews: 82,
    })
  })
})

describe("file names", () => {
  const at = new Date("2026-12-11T10:00:00Z")

  it("uses the list name for one list and a generic name for several", () => {
    expect(exportFileName(["Osijek salons"], at, "Europe/Zagreb")).toBe(
      "Osijek salons-2026-12-11.csv",
    )
    expect(exportFileName(["A", "B"], at, "Europe/Zagreb")).toBe(
      "callscan-export-2026-12-11.csv",
    )
  })

  it("strips path and reserved characters", () => {
    expect(safeFileName('a/b\\c:d*e?f"g<h>i|j')).toBe("a b c d e f g h i j")
    expect(safeFileName("  ..hidden. ")).toBe("hidden")
    expect(safeFileName("tab\there\nnew")).toBe("tab here new")
    expect(safeFileName("///")).toBe("list")
    expect(safeFileName("x".repeat(120))).toHaveLength(80)
    expect(safeFileName("Čakovec frizeri")).toBe("Čakovec frizeri")
  })

  it("builds a Content-Disposition with an ASCII fallback", () => {
    expect(asciiFileName("Đakovo čšž-2026.csv")).toBe("Dakovo csz-2026.csv")
    expect(contentDisposition("Đakovo (1).csv")).toBe(
      "attachment; filename=\"Dakovo (1).csv\"; filename*=UTF-8''%C4%90akovo%20%281%29.csv",
    )
  })
})
