import { describe, expect, it } from "vitest"

import { relativeTime } from "./relative-time"

const NOW = new Date("2026-12-11T12:00:00Z")
const ago = (seconds: number) => new Date(NOW.getTime() - seconds * 1000)

describe("relativeTime", () => {
  it("says just now under a minute", () => {
    expect(relativeTime(ago(0), NOW)).toBe("just now")
    expect(relativeTime(ago(59), NOW)).toBe("just now")
  })

  it("uses the largest whole unit", () => {
    expect(relativeTime(ago(5 * 60), NOW)).toBe("5 min. ago")
    expect(relativeTime(ago(3 * 3600), NOW)).toBe("3 hr. ago")
    expect(relativeTime(ago(24 * 3600), NOW)).toBe("yesterday")
    expect(relativeTime(ago(3 * 86400), NOW)).toBe("3 days ago")
    expect(relativeTime(ago(14 * 86400), NOW)).toBe("2 wk. ago")
  })
})
