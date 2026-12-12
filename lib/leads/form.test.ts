import { describe, expect, it } from "vitest"

import {
  cleanContactField,
  cleanNotes,
  EMPTY_LEAD_FORM,
  leadFromForm,
  leadToForm,
  type LeadFormValues,
} from "./form"

function form(values: Partial<LeadFormValues>): LeadFormValues {
  return { ...EMPTY_LEAD_FORM, company: "Salon Ana", phone: "099 783 8140", ...values }
}

function columns(values: Partial<LeadFormValues>, phoneRequired = true) {
  const result = leadFromForm(form(values), { phoneRequired })
  if (!result.ok) throw new Error(JSON.stringify(result.errors))
  return result.columns
}

function errors(values: Partial<LeadFormValues>, phoneRequired = true) {
  const result = leadFromForm(form(values), { phoneRequired })
  if (result.ok) throw new Error("expected errors")
  return result.errors
}

describe("leadFromForm", () => {
  it("maps a minimal lead", () => {
    const lead = columns({})
    expect(lead).toMatchObject({
      company: "Salon Ana",
      phone: "099 783 8140",
      phone_normalized: "+385997838140",
      website_kind: "none",
      website_url: null,
      booking_url: null,
      notes: null,
    })
  })

  it("only returns the form's columns, never hours, rating or place id", () => {
    const keys = Object.keys(columns({}))
    expect(keys).not.toContain("working_hours")
    expect(keys).not.toContain("google_rating")
    expect(keys).not.toContain("google_reviews")
    expect(keys).not.toContain("place_id")
    expect(keys).not.toContain("rowNumber")
  })

  it("requires a company, and a phone unless told otherwise", () => {
    expect(errors({ company: "  " })).toEqual({ company: "Enter the company name." })
    expect(errors({ phone: "" })).toEqual({ phone: "Enter a phone number." })
    expect(columns({ phone: "" }, false)).toMatchObject({ phone: null, phone_normalized: null })
  })

  it("normalizes the phone with the lead's country", () => {
    expect(columns({ phone: "030 123 4567", country: "Germany" }).phone_normalized).toBe(
      "+49301234567",
    )
    expect(columns({ phone: "not a phone" }).phone_normalized).toBeNull()
  })

  it("classifies the website like the import", () => {
    expect(columns({ website: "salon-ana.hr" })).toMatchObject({
      website_kind: "web",
      website_url: "https://salon-ana.hr/",
      website_domain: "salon-ana.hr",
    })
    const social = columns({ website: "https://www.facebook.com/salonana" })
    expect(social).toMatchObject({
      website_kind: "social",
      facebook_url: "https://www.facebook.com/salonana",
      website_domain: null,
    })
    expect(columns({ website: "https://www.instagram.com/salonana/" })).toMatchObject({
      website_kind: "social",
      instagram_url: "https://www.instagram.com/salonana/",
    })
  })

  it("treats a website on a booking platform as the booking link too", () => {
    const lead = columns({ website: "https://www.fresha.com/a/salon-ana" })
    expect(lead.website_kind).toBe("booking")
    expect(lead.booking_url).toBe(lead.website_url)
  })

  it("keeps a booking link next to a website", () => {
    const lead = columns({ website: "salon-ana.hr", booking: "https://www.fresha.com/a/ana" })
    expect(lead.website_kind).toBe("web")
    expect(lead.booking_url).toBe("https://www.fresha.com/a/ana")
  })

  it("rejects links it can't read", () => {
    expect(errors({ website: "not a link" }).website).toBeDefined()
    expect(errors({ booking: "ftp://x.hr" }).booking).toBeDefined()
    expect(errors({ facebook: "javascript:alert(1)" }).facebook).toBeDefined()
    expect(errors({ instagram: "a b" }).instagram).toBeDefined()
    expect(errors({ google_url: "maps.google.com/x" }).google_url).toBeDefined()
    expect(columns({ google_url: "https://maps.google.com/?cid=1" }).google_url).toBe(
      "https://maps.google.com/?cid=1",
    )
  })

  it("checks the email loosely", () => {
    expect(columns({ email: " Ana@Salon.hr " }).email).toBe("Ana@Salon.hr")
    expect(columns({ email: "mailto:ana@salon.hr" }).email).toBe("ana@salon.hr")
    expect(errors({ email: "ana@" }).email).toBeDefined()
    expect(errors({ email: "ana salon@x.hr" }).email).toBeDefined()
  })

  it("limits lengths instead of cutting text", () => {
    expect(errors({ company: "x".repeat(201) }).company).toMatch(/at most 200/)
    expect(errors({ city: "x".repeat(101) }).city).toMatch(/at most 100/)
    expect(errors({ notes: "x".repeat(5001) }).notes).toMatch(/at most 5000/)
    expect(columns({ notes: "x".repeat(5000) }).notes).toHaveLength(5000)
  })

  it("keeps the line breaks of the notes", () => {
    expect(columns({ notes: "  call\r\nafter lunch\n\n  " }).notes).toBe("call\nafter lunch")
  })

  it("collapses spaces in short fields and turns blanks into null", () => {
    const lead = columns({ company: "Salon   Ana ", type: "  ", city: " Osijek  " })
    expect(lead).toMatchObject({ company: "Salon Ana", type: null, city: "Osijek" })
  })
})

describe("leadToForm", () => {
  const lead = {
    company: "Salon Ana",
    phone: "099 783 8140",
    website_url: "https://www.fresha.com/a/salon-ana",
    booking_url: "https://www.fresha.com/a/salon-ana",
    type: null,
    city: "Osijek",
    country: "Croatia",
    google_url: null,
    owner_name: "Ana",
    email: null,
    facebook_url: null,
    instagram_url: null,
    notes: null,
  }

  it("fills the form, with empty strings for no data", () => {
    const values = leadToForm(lead)
    expect(values.city).toBe("Osijek")
    expect(values.type).toBe("")
    expect(values.notes).toBe("")
  })

  it("shows a booking link that is the website only under Website", () => {
    const values = leadToForm(lead)
    expect(values.website).toBe(lead.website_url)
    expect(values.booking).toBe("")
  })

  it("shows a separate booking link", () => {
    const values = leadToForm({ ...lead, website_url: "https://salon-ana.hr/" })
    expect(values.booking).toBe("https://www.fresha.com/a/salon-ana")
  })

  it("round-trips: saving an unchanged form changes nothing", () => {
    const result = leadFromForm(leadToForm(lead), { phoneRequired: true })
    expect(result.ok && result.columns).toMatchObject({
      website_url: lead.website_url,
      booking_url: lead.booking_url,
      website_kind: "booking",
    })
  })

  it("clearing Website clears both when the booking link was the website", () => {
    const values = { ...leadToForm(lead), website: "" }
    const result = leadFromForm(values, { phoneRequired: true })
    expect(result.ok && result.columns).toMatchObject({
      website_url: null,
      booking_url: null,
      website_kind: "none",
    })
  })

  it("changing Web to Facebook changes the kind", () => {
    const values = {
      ...leadToForm({ ...lead, website_url: "https://salon-ana.hr/", booking_url: null }),
      website: "https://www.facebook.com/salonana",
    }
    const result = leadFromForm(values, { phoneRequired: true })
    expect(result.ok && result.columns).toMatchObject({
      website_kind: "social",
      website_domain: null,
      facebook_url: "https://www.facebook.com/salonana",
    })
  })
})

describe("cleanContactField", () => {
  it("turns blanks into null", () => {
    expect(cleanContactField("owner_name", "   ")).toEqual({ ok: true, value: null })
  })

  it("cleans a name", () => {
    expect(cleanContactField("owner_name", "  Ana   Horvat ")).toEqual({
      ok: true,
      value: "Ana Horvat",
    })
  })

  it("checks an email", () => {
    expect(cleanContactField("email", "mailto:ana@salon.hr")).toEqual({
      ok: true,
      value: "ana@salon.hr",
    })
    expect(cleanContactField("email", "ana")).toMatchObject({ ok: false })
  })

  it("cleans a link", () => {
    expect(cleanContactField("facebook_url", "facebook.com/salonana?fbclid=1")).toEqual({
      ok: true,
      value: "https://facebook.com/salonana",
    })
    expect(cleanContactField("instagram_url", "not a link")).toMatchObject({ ok: false })
  })
})

describe("cleanNotes", () => {
  it("returns null for blank notes", () => {
    expect(cleanNotes(" \n ")).toBeNull()
  })
})
