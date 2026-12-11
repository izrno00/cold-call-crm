import { describe, expect, it } from "vitest"

import { TEMPLATE_COLUMNS } from "./columns"
import { mapRow } from "./map-row"
import { decodeCsvBytes, parseCsv } from "./read"
import { blankTemplateCsv } from "./template"
import { guardFormula, toCsv } from "./write"

describe("guardFormula", () => {
  it("prefixes values a spreadsheet would run", () => {
    expect(guardFormula("=SUM(A1)")).toBe("'=SUM(A1)")
    expect(guardFormula("@cmd")).toBe("'@cmd")
    expect(guardFormula("\tx")).toBe("'\tx")
    expect(guardFormula("\rx")).toBe("'\rx")
    expect(guardFormula("+cmd")).toBe("'+cmd")
    expect(guardFormula("-x")).toBe("'-x")
  })

  it("leaves phones, negative numbers and plain text alone", () => {
    expect(guardFormula("+385 99 783 8140")).toBe("+385 99 783 8140")
    expect(guardFormula("-5")).toBe("-5")
    expect(guardFormula("Salon")).toBe("Salon")
  })
})

describe("toCsv", () => {
  it("uses a BOM, ; delimiter, CRLF and decimal commas", () => {
    expect(toCsv(["a", "b", "c"], [{ a: "x", b: 4.2, c: null }])).toBe(
      "﻿a;b;c\r\nx;4,2;\r\n",
    )
  })

  it("quotes values with delimiters, commas, quotes and newlines", () => {
    expect(toCsv(["a"], [{ a: 'Bar "Kod Ive"; Osijek, HR\nline 2' }])).toBe(
      '﻿a\r\n"Bar ""Kod Ive""; Osijek, HR\nline 2"\r\n',
    )
  })

  it("writes objects as JSON and booleans as TRUE/FALSE", () => {
    expect(toCsv(["h", "b"], [{ h: { mon: [] }, b: true }])).toBe(
      '﻿h;b\r\n"{""mon"":[]}";TRUE\r\n',
    )
  })

  it("round-trips through parseCsv and mapRow", () => {
    const hours = {
      mon: [["09:00", "17:00"]],
      tue: [],
      wed: [],
      thu: [],
      fri: [],
      sat: [["00:00", "24:00"]],
      sun: [],
    }
    const source = {
      name: "=HYPERLINK(\"x\")",
      phone: "+385 99 783 8140",
      website: "https://salon.hr/",
      booking_appointment_link: "https://zoyya.com/salon",
      type: "Hair salon; barber",
      city: "Čakovec",
      country: "Croatia",
      country_code: "HR",
      place_id: "ChIJ1",
      working_hours: hours,
      rating: 4.2,
      reviews: 82,
      owner_name: "-Ana",
      email: "ana@salon.hr",
      facebook: "https://facebook.com/salon",
      instagram: null,
    }
    const csv = toCsv(TEMPLATE_COLUMNS, [source])
    const text = decodeCsvBytes(new TextEncoder().encode(csv))!
    const parsed = parseCsv(text)
    if (!parsed.ok) throw new Error(parsed.error.kind)
    expect(parsed.headers).toEqual([...TEMPLATE_COLUMNS])

    const raw = parsed.rows[0].data
    expect(raw.name).toBe('=HYPERLINK("x")')
    expect(raw.owner_name).toBe("-Ana")
    expect(raw.rating).toBe("4,2")

    const { draft, skip } = mapRow(raw, parsed.rows[0].rowNumber)
    expect(skip).toBeNull()
    expect(draft).toMatchObject({
      rowNumber: 2,
      company: '=HYPERLINK("x")',
      phone: "+385 99 783 8140",
      phone_normalized: "+385997838140",
      website_kind: "web",
      booking_url: "https://zoyya.com/salon",
      type: "Hair salon; barber",
      city: "Čakovec",
      working_hours: hours,
      google_rating: 4.2,
      google_reviews: 82,
      owner_name: "-Ana",
      email: "ana@salon.hr",
      facebook_url: "https://facebook.com/salon",
      instagram_url: null,
    })
  })
})

describe("blankTemplateCsv", () => {
  it("is the header row only, and parses back as an empty file", () => {
    const csv = blankTemplateCsv()
    expect(csv).toBe(`﻿${TEMPLATE_COLUMNS.join(";")}\r\n`)
    expect(parseCsv(decodeCsvBytes(new TextEncoder().encode(csv))!)).toEqual({
      ok: false,
      error: { kind: "empty" },
    })
  })
})
