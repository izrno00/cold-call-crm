import { describe, expect, it } from "vitest"

import {
  EMAIL_LINK_COPY,
  EMAIL_LINK_DESTINATION,
  EMAIL_LINK_TYPES,
  isEmailLinkType,
  linkInvalidPath,
} from "./email-link"

describe("isEmailLinkType", () => {
  it("accepts the three link types the templates send", () => {
    expect(isEmailLinkType("invite")).toBe(true)
    expect(isEmailLinkType("recovery")).toBe(true)
    expect(isEmailLinkType("email_change")).toBe(true)
  })

  it("rejects other Supabase types, inherited keys and non-strings", () => {
    expect(isEmailLinkType("signup")).toBe(false)
    expect(isEmailLinkType("magiclink")).toBe(false)
    expect(isEmailLinkType("email")).toBe(false)
    expect(isEmailLinkType("toString")).toBe(false)
    expect(isEmailLinkType("__proto__")).toBe(false)
    expect(isEmailLinkType("")).toBe(false)
    expect(isEmailLinkType(null)).toBe(false)
    expect(isEmailLinkType(undefined)).toBe(false)
    expect(isEmailLinkType(["invite"])).toBe(false)
  })
})

describe("email link destinations", () => {
  it("are fixed same-site paths per type", () => {
    expect(EMAIL_LINK_DESTINATION.invite).toBe("/onboarding")
    expect(EMAIL_LINK_DESTINATION.recovery).toBe("/reset-password")
    expect(EMAIL_LINK_DESTINATION.email_change).toBe(
      "/settings?toast=email_updated"
    )
  })

  it("every type has a title and a description", () => {
    expect(EMAIL_LINK_TYPES).toEqual(["invite", "recovery", "email_change"])
    for (const type of EMAIL_LINK_TYPES) {
      expect(EMAIL_LINK_COPY[type].title).not.toBe("")
      expect(EMAIL_LINK_COPY[type].description).not.toBe("")
    }
  })
})

describe("linkInvalidPath", () => {
  it("tells signed-out users on the login page", () => {
    expect(linkInvalidPath(false)).toBe("/login?error=link_invalid")
  })

  it("tells signed-in users on the dashboard, since /login bounces them", () => {
    expect(linkInvalidPath(true)).toBe("/dashboard?toast=link_invalid")
  })
})
