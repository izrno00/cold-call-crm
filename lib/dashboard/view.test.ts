import { describe, expect, it } from "vitest"

import { dashboardSearch, parseMetric, parsePeriod, parseScope } from "./view"

describe("parseMetric and parsePeriod", () => {
  it("read the known values", () => {
    expect(parseMetric("positives")).toBe("positives")
    expect(parseMetric("sales")).toBe("sales")
    expect(parsePeriod("week")).toBe("week")
  })

  it("fall back to dials and month", () => {
    for (const value of [null, undefined, "", "Sales", "constructor"]) {
      expect(parseMetric(value)).toBe("dials")
      expect(parsePeriod(value)).toBe("month")
    }
  })
})

describe("parseScope", () => {
  it("gives the admin the team", () => {
    expect(parseScope("team", true)).toBe("team")
    expect(parseScope(["team", "me"], true)).toBe("team")
  })

  it("reads a caller's team as their own", () => {
    expect(parseScope("team", false)).toBe("me")
    expect(parseScope(["team"], false)).toBe("me")
  })

  it("falls back to me", () => {
    for (const value of [null, undefined, "", "Team", "me", [], ["me", "team"]]) {
      expect(parseScope(value, true)).toBe("me")
    }
  })
})

describe("dashboardSearch", () => {
  it("writes what differs from the defaults", () => {
    expect(dashboardSearch("", { metric: "sales" })).toBe("?metric=sales")
    expect(dashboardSearch("?metric=sales", { period: "week" })).toBe("?metric=sales&period=week")
  })

  it("leaves the defaults out", () => {
    expect(dashboardSearch("?metric=sales&period=week", { metric: "dials" })).toBe("?period=week")
    expect(dashboardSearch("?period=week", { period: "month" })).toBe("")
  })

  it("switches the scope and keeps the graph's choice", () => {
    expect(dashboardSearch("?metric=sales&period=week", { scope: "team" })).toBe(
      "?metric=sales&period=week&scope=team",
    )
    expect(dashboardSearch("?scope=team&metric=sales", { scope: "me" })).toBe("?metric=sales")
    expect(dashboardSearch("?scope=all", { period: "week" })).toBe("?period=week")
  })

  it("keeps other parameters and drops unknown values", () => {
    expect(dashboardSearch("?scope=team&metric=x", { period: "week" })).toBe(
      "?scope=team&period=week",
    )
    expect(dashboardSearch("?toast=x&scope=team", { scope: "me" })).toBe("?toast=x")
  })
})
