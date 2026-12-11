import { describe, expect, it } from "vitest"

import { safeNextPath } from "./safe-next-path"

describe("safeNextPath", () => {
  it("accepts same-site paths, with query strings", () => {
    expect(safeNextPath("/lists")).toBe("/lists")
    expect(safeNextPath("/lists?x=1&y=2")).toBe("/lists?x=1&y=2")
    expect(safeNextPath("/admin/invites#top")).toBe("/admin/invites#top")
  })

  it("rejects protocol-relative and backslash tricks", () => {
    expect(safeNextPath("//evil.com")).toBe("/dashboard")
    expect(safeNextPath("/\\evil.com")).toBe("/dashboard")
    expect(safeNextPath("/\t/evil.com")).toBe("/dashboard")
    expect(safeNextPath("/\n/evil.com")).toBe("/dashboard")
  })

  it("rejects absolute URLs and non-paths", () => {
    expect(safeNextPath("https://evil.com")).toBe("/dashboard")
    expect(safeNextPath("javascript:alert(1)")).toBe("/dashboard")
    expect(safeNextPath("lists")).toBe("/dashboard")
  })

  it("falls back for empty or non-string input", () => {
    expect(safeNextPath("")).toBe("/dashboard")
    expect(safeNextPath(undefined)).toBe("/dashboard")
    expect(safeNextPath(null)).toBe("/dashboard")
    expect(safeNextPath(["/lists"])).toBe("/dashboard")
  })
})
