import { describe, expect, it } from "vitest"

import { authErrorMessage } from "./auth-errors"

describe("authErrorMessage", () => {
  it("maps known codes", () => {
    expect(authErrorMessage({ code: "email_exists" }, "x")).toBe(
      "This email already has an account."
    )
    expect(authErrorMessage({ code: "over_email_send_rate_limit" }, "x")).toBe(
      "Too many emails right now. Try again in an hour."
    )
  })

  it("maps any 429 to the rate-limit message", () => {
    expect(authErrorMessage({ status: 429 }, "x")).toMatch(/Too many attempts/)
  })

  it("falls back for unknown or missing errors", () => {
    expect(authErrorMessage({ code: "user_not_found" }, "Fallback")).toBe(
      "Fallback"
    )
    expect(authErrorMessage(null, "Fallback")).toBe("Fallback")
  })
})
