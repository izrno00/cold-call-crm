import { describe, expect, it } from "vitest"

import { FIELD_MAX, mapRow } from "./map-row"

const base = { name: "Salon Ana", phone: "+385 99 783 8140" }

describe("mapRow", () => {
  it("maps a full Outscraper row", () => {
    const { draft, skip, closed } = mapRow(
      {
        name: "  Salon   Ana ",
        phone: "+385 99 783 8140",
        website: "https://www.salon-ana.hr/",
        booking_appointment_link: "https://zoyya.com/salon-ana",
        type: "Hair salon",
        city: "Osijek",
        country: "Croatia",
        country_code: "HR",
        location_link: "https://www.google.com/maps/place/?q=place_id:ChIJ1",
        place_id: "ChIJ1",
        working_hours: '{"Monday": ["9AM-5PM"], "Sunday": ["Closed"]}',
        rating: "4,2",
        reviews: "82",
        business_status: "OPERATIONAL",
      },
      7,
    )
    expect(skip).toBeNull()
    expect(closed).toBeNull()
    expect(draft).toEqual({
      rowNumber: 7,
      company: "Salon Ana",
      phone: "+385 99 783 8140",
      phone_normalized: "+385997838140",
      website_url: "https://www.salon-ana.hr/",
      website_domain: "salon-ana.hr",
      website_kind: "web",
      booking_url: "https://zoyya.com/salon-ana",
      type: "Hair salon",
      city: "Osijek",
      country: "Croatia",
      google_url: "https://www.google.com/maps/place/?q=place_id:ChIJ1",
      place_id: "ChIJ1",
      owner_name: null,
      email: null,
      facebook_url: null,
      instagram_url: null,
      working_hours: {
        mon: [["09:00", "17:00"]],
        tue: [],
        wed: [],
        thu: [],
        fri: [],
        sat: [],
        sun: [],
      },
      google_rating: 4.2,
      google_reviews: 82,
    })
  })

  it("skips a blank name as no_name (before no_phone)", () => {
    expect(mapRow({ name: "   ", phone: "" }, 2).skip).toBe("no_name")
    expect(mapRow({ phone: "1" }, 2).draft.company).toBe("")
  })

  it("skips an empty phone as no_phone", () => {
    expect(mapRow({ name: "Salon" }, 2).skip).toBe("no_phone")
    expect(mapRow({ name: "Salon", phone: "  " }, 2).skip).toBe("no_phone")
  })

  it("skips closed businesses", () => {
    expect(mapRow({ ...base, business_status: "CLOSED_TEMPORARILY" }, 2)).toMatchObject({
      skip: "closed",
      closed: "temporarily",
    })
    expect(mapRow({ ...base, business_status: "closed_permanently" }, 2)).toMatchObject({
      skip: "closed",
      closed: "permanently",
    })
    expect(mapRow({ name: "X", business_status: "CLOSED_TEMPORARILY" }, 2)).toMatchObject({
      skip: "no_phone",
      closed: null,
    })
  })

  it("normalizes a phone without + using HR by default", () => {
    expect(mapRow({ name: "S", phone: "099 783 8140" }, 2).draft.phone_normalized).toBe(
      "+385997838140",
    )
  })

  it("uses country_code, then country, for the phone", () => {
    expect(
      mapRow({ name: "S", phone: "020 7946 0958", country_code: "GB" }, 2).draft
        .phone_normalized,
    ).toBe("+442079460958")
    expect(
      mapRow({ name: "S", phone: "020 7946 0958", country: "United Kingdom" }, 2)
        .draft.phone_normalized,
    ).toBe("+442079460958")
  })

  it("keeps an unparseable phone as entered, without a normalized one", () => {
    const { draft, skip } = mapRow({ name: "S", phone: "ask at the desk" }, 2)
    expect(skip).toBeNull()
    expect(draft.phone).toBe("ask at the desk")
    expect(draft.phone_normalized).toBeNull()
  })

  it("a booking platform as the website", () => {
    const { draft } = mapRow({ ...base, website: "https://booksy.com/hr-hr/1_ana" }, 2)
    expect(draft.website_kind).toBe("booking")
    expect(draft.booking_url).toBe("https://booksy.com/hr-hr/1_ana")
    expect(draft.website_domain).toBeNull()
  })

  it("social in the booking column goes to the FB/IG field", () => {
    const { draft } = mapRow(
      { ...base, booking_appointment_link: "https://www.facebook.com/ana" },
      2,
    )
    expect(draft.website_kind).toBe("social")
    expect(draft.facebook_url).toBe("https://www.facebook.com/ana")
    expect(draft.booking_url).toBeNull()
  })

  it("reads the template's extra columns, which win over derived links", () => {
    const { draft } = mapRow(
      {
        ...base,
        website: "https://facebook.com/derived",
        owner_name: "Ana Anić",
        email: "mailto:ana@salon.hr",
        facebook: "facebook.com/explicit",
        instagram: "https://instagram.com/ana%3Figsh%3Dx",
      },
      2,
    )
    expect(draft.owner_name).toBe("Ana Anić")
    expect(draft.email).toBe("ana@salon.hr")
    expect(draft.facebook_url).toBe("https://facebook.com/explicit")
    expect(draft.instagram_url).toBe("https://instagram.com/ana")
  })

  it("rating must be 0–5 and is rounded to one decimal", () => {
    expect(mapRow({ ...base, rating: "4,25" }, 2).draft.google_rating).toBe(4.3)
    expect(mapRow({ ...base, rating: "5" }, 2).draft.google_rating).toBe(5)
    expect(mapRow({ ...base, rating: "7" }, 2).draft.google_rating).toBeNull()
    expect(mapRow({ ...base, rating: "" }, 2).draft.google_rating).toBeNull()
    expect(mapRow({ ...base, reviews: "abc" }, 2).draft.google_reviews).toBeNull()
  })

  it("keeps only http(s) Google links, unchanged", () => {
    const link = "https://www.google.com/maps/search/?api=1&query=a%2Cb"
    expect(mapRow({ ...base, location_link: link }, 2).draft.google_url).toBe(link)
    expect(mapRow({ ...base, location_link: "maps" }, 2).draft.google_url).toBeNull()
  })

  it("caps field lengths", () => {
    const { draft } = mapRow(
      { name: "x".repeat(500), phone: "1".repeat(80), city: "c".repeat(300) },
      2,
    )
    expect(draft.company).toHaveLength(FIELD_MAX.company)
    expect(draft.phone).toHaveLength(FIELD_MAX.phone)
    expect(draft.city).toHaveLength(FIELD_MAX.text)
    expect(
      mapRow({ ...base, website: `https://salon.hr/${"a".repeat(3000)}` }, 2).draft
        .website_url,
    ).toBeNull()
  })

  it("is deterministic", () => {
    const raw = { ...base, website: "http://facebook.com/Mati%25C4%2587", rating: "4,6" }
    expect(mapRow(raw, 3)).toEqual(mapRow({ ...raw }, 3))
  })
})
