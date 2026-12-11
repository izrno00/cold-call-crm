import { describe, expect, it } from "vitest"

import { classifyWebsite } from "./classify"
import { BOOKING_HOSTS, DIRECTORY_HOSTS, SOCIAL_HOSTS, hostMatches } from "./hosts"

describe("hostMatches", () => {
  it("matches a dotted entry and its subdomains", () => {
    expect(hostMatches("facebook.com", SOCIAL_HOSTS)).toBe(true)
    expect(hostMatches("web.facebook.com", SOCIAL_HOSTS)).toBe(true)
    expect(hostMatches("notfacebook.com", SOCIAL_HOSTS)).toBe(false)
  })

  it("matches an undotted entry under any TLD, as a whole label", () => {
    expect(hostMatches("booksy.com", BOOKING_HOSTS)).toBe(true)
    expect(hostMatches("pl.booksy.com", BOOKING_HOSTS)).toBe(true)
    expect(hostMatches("fresha.co.uk", BOOKING_HOSTS)).toBe(true)
    expect(hostMatches("mybooksy.com", BOOKING_HOSTS)).toBe(false)
    expect(hostMatches("polomap.hr", DIRECTORY_HOSTS)).toBe(true)
  })

  it("doesn't treat the TLD as a name", () => {
    expect(hostMatches("salon.booksy", BOOKING_HOSTS)).toBe(false)
  })
})

describe("classifyWebsite", () => {
  it("empty → none", () => {
    expect(classifyWebsite({})).toEqual({
      websiteKind: "none",
      websiteUrl: null,
      websiteDomain: null,
      bookingUrl: null,
      facebookUrl: null,
      instagramUrl: null,
    })
  })

  it("a normal site → web with its domain", () => {
    const r = classifyWebsite({ website: "https://www.Salon.hr/" })
    expect(r.websiteKind).toBe("web")
    expect(r.websiteUrl).toBe("https://www.salon.hr/")
    expect(r.websiteDomain).toBe("salon.hr")
  })

  it("a site builder subdomain counts as web", () => {
    const r = classifyWebsite({ website: "http://detailingcarscatic.mydurable.com/" })
    expect(r.websiteKind).toBe("web")
    expect(r.websiteDomain).toBe("detailingcarscatic.mydurable.com")
  })

  it("Facebook → social, copied to facebookUrl", () => {
    const r = classifyWebsite({ website: "https://m.facebook.com/salon" })
    expect(r).toMatchObject({
      websiteKind: "social",
      websiteUrl: "https://m.facebook.com/salon",
      websiteDomain: null,
      facebookUrl: "https://m.facebook.com/salon",
      instagramUrl: null,
    })
  })

  it("Instagram → social, copied to instagramUrl", () => {
    const r = classifyWebsite({ website: "instagr.am/salon" })
    expect(r.websiteKind).toBe("social")
    expect(r.instagramUrl).toBe("https://instagr.am/salon")
  })

  it("a booking platform as the website → booking", () => {
    const r = classifyWebsite({ website: "https://booksy.com/hr-hr/123_salon" })
    expect(r).toMatchObject({
      websiteKind: "booking",
      websiteUrl: "https://booksy.com/hr-hr/123_salon",
      bookingUrl: "https://booksy.com/hr-hr/123_salon",
      websiteDomain: null,
    })
  })

  it("a directory listing → none, URL kept", () => {
    const r = classifyWebsite({ website: "https://www.mojkvart.hr/Osijek/x/" })
    expect(r.websiteKind).toBe("none")
    expect(r.websiteUrl).toBe("https://www.mojkvart.hr/Osijek/x/")
    expect(r.websiteDomain).toBeNull()
  })

  it("garbage → none", () => {
    expect(classifyWebsite({ website: "n/a" }).websiteKind).toBe("none")
  })

  it("web + booking link → web, with the booking URL (both badges)", () => {
    const r = classifyWebsite({
      website: "https://salon.hr",
      booking: "https://zoyya.com/salon",
    })
    expect(r.websiteKind).toBe("web")
    expect(r.bookingUrl).toBe("https://zoyya.com/salon")
  })

  it("a booking link with no website → booking", () => {
    const r = classifyWebsite({ booking: "https://www.fresha.com/a/salon" })
    expect(r.websiteKind).toBe("booking")
    expect(r.websiteUrl).toBeNull()
    expect(r.bookingUrl).toBe("https://www.fresha.com/a/salon")
  })

  it("any page in the booking column counts as a booking link", () => {
    const r = classifyWebsite({ booking: "https://salon.hr/rezervacije" })
    expect(r.websiteKind).toBe("booking")
    expect(r.bookingUrl).toBe("https://salon.hr/rezervacije")
  })

  it("the booking column wins over a booking-platform website", () => {
    const r = classifyWebsite({
      website: "https://booksy.com/a",
      booking: "https://booksy.com/b",
    })
    expect(r.websiteKind).toBe("booking")
    expect(r.bookingUrl).toBe("https://booksy.com/b")
  })

  it("social in the booking column → FB/IG field, not a booking link", () => {
    const r = classifyWebsite({
      website: "https://salon.hr",
      booking: "https://www.instagram.com/salon",
    })
    expect(r.websiteKind).toBe("web")
    expect(r.bookingUrl).toBeNull()
    expect(r.instagramUrl).toBe("https://www.instagram.com/salon")
  })

  it("social only in the booking column → social", () => {
    const r = classifyWebsite({ booking: "https://facebook.com/salon" })
    expect(r.websiteKind).toBe("social")
    expect(r.facebookUrl).toBe("https://facebook.com/salon")
  })

  it("Facebook website + Instagram booking link → both fields", () => {
    const r = classifyWebsite({
      website: "https://facebook.com/salon",
      booking: "https://instagram.com/salon",
    })
    expect(r.websiteKind).toBe("social")
    expect(r.facebookUrl).toBe("https://facebook.com/salon")
    expect(r.instagramUrl).toBe("https://instagram.com/salon")
  })

  it("directory website + booking link → booking", () => {
    const r = classifyWebsite({
      website: "https://mojkvart.hr/x",
      booking: "https://planator.hr/salon",
    })
    expect(r.websiteKind).toBe("booking")
    expect(r.bookingUrl).toBe("https://planator.hr/salon")
  })

  it("a directory page in the booking column is ignored", () => {
    const r = classifyWebsite({ booking: "https://polomap.com/x" })
    expect(r.websiteKind).toBe("none")
    expect(r.bookingUrl).toBeNull()
  })
})
