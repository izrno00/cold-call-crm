import type { Enums } from "../supabase/database.types"
import {
  BOOKING_HOSTS,
  DIRECTORY_HOSTS,
  FACEBOOK_HOSTS,
  INSTAGRAM_HOSTS,
  hostMatches,
} from "./hosts"
import { cleanUrl, normalizeDomain } from "./normalize"

type WebsiteKind = Enums<"website_kind">

export type WebsiteClassification = {
  websiteKind: WebsiteKind
  /** The cleaned `website` value, whatever its kind (kept for export). */
  websiteUrl: string | null
  /** Set only for kind `web`: the domain is what audits match on. */
  websiteDomain: string | null
  bookingUrl: string | null
  facebookUrl: string | null
  instagramUrl: string | null
}

type LinkClass = "facebook" | "instagram" | "booking" | "directory" | "web"

function classifyLink(url: string): LinkClass {
  const host = new URL(url).hostname
  if (hostMatches(host, FACEBOOK_HOSTS)) return "facebook"
  if (hostMatches(host, INSTAGRAM_HOSTS)) return "instagram"
  if (hostMatches(host, BOOKING_HOSTS)) return "booking"
  if (hostMatches(host, DIRECTORY_HOSTS)) return "directory"
  return "web"
}

/**
 * Whether a cleaned link points to Facebook or Instagram, for saving a demo
 * contact to the lead only when it really is a profile link (PRD §4.1).
 */
export function socialNetworkOf(url: string): "facebook" | "instagram" | null {
  const cls = classifyLink(url)
  return cls === "facebook" || cls === "instagram" ? cls : null
}

/**
 * Classifies a lead's `website` and `booking_appointment_link` values
 * (PRD §7.4):
 * - social (Facebook/Instagram) → kind `social`, link copied to FB/IG
 * - booking platform → kind `booking`, `bookingUrl` = that URL
 * - directory listing or empty → kind `none`
 * - anything else → kind `web`
 *
 * The booking column is classified the same way: a social link goes to
 * FB/IG, a booking platform or any other page becomes `bookingUrl`
 * (a directory page is ignored). With no usable website, a booking link
 * makes the kind `booking`, and a social link there makes it `social`.
 */
export function classifyWebsite(input: {
  website?: string | null
  booking?: string | null
}): WebsiteClassification {
  const website = cleanUrl(input.website)
  const booking = cleanUrl(input.booking)

  const result: WebsiteClassification = {
    websiteKind: "none",
    websiteUrl: website,
    websiteDomain: null,
    bookingUrl: null,
    facebookUrl: null,
    instagramUrl: null,
  }

  if (website) {
    const cls = classifyLink(website)
    if (cls === "facebook") {
      result.websiteKind = "social"
      result.facebookUrl = website
    } else if (cls === "instagram") {
      result.websiteKind = "social"
      result.instagramUrl = website
    } else if (cls === "booking") {
      result.websiteKind = "booking"
      result.bookingUrl = website
    } else if (cls === "web") {
      result.websiteKind = "web"
      result.websiteDomain = normalizeDomain(website)
    }
  }

  if (booking) {
    const cls = classifyLink(booking)
    if (cls === "facebook" || cls === "instagram") {
      if (cls === "facebook") result.facebookUrl ??= booking
      else result.instagramUrl ??= booking
      if (result.websiteKind === "none") result.websiteKind = "social"
    } else if (cls !== "directory") {
      // The dedicated booking column wins over a booking-platform website.
      result.bookingUrl = booking
      if (result.websiteKind === "none") result.websiteKind = "booking"
    }
  }

  return result
}
