import { describe, expect, it } from "vitest"

import { findInFileDuplicates } from "./dedupe"

const row = (rowNumber: number, place_id: string | null, phone_normalized: string | null) => ({
  rowNumber,
  place_id,
  phone_normalized,
})

describe("findInFileDuplicates", () => {
  it("finds no duplicates in distinct rows", () => {
    expect(findInFileDuplicates([row(2, "a", "+1"), row(3, "b", "+2")]).size).toBe(0)
  })

  it("matches by place_id first", () => {
    const d = findInFileDuplicates([row(2, "a", "+1"), row(3, "a", "+1")])
    expect(d.get(3)).toEqual({ of: 2, by: "place_id" })
  })

  it("matches by phone when place_ids differ or are missing", () => {
    const d = findInFileDuplicates([
      row(2, "a", "+1"),
      row(3, "b", "+1"),
      row(4, null, "+1"),
    ])
    expect(d.get(3)).toEqual({ of: 2, by: "phone" })
    expect(d.get(4)).toEqual({ of: 2, by: "phone" })
  })

  it("ignores missing keys", () => {
    expect(findInFileDuplicates([row(2, null, null), row(3, null, null)]).size).toBe(0)
  })

  it("only first occurrences register keys", () => {
    // Row 3 is a duplicate of 2 (phone), so its place_id "b" isn't registered:
    // row 4 (place "b", new phone) is not a duplicate.
    const d = findInFileDuplicates([
      row(2, "a", "+1"),
      row(3, "b", "+1"),
      row(4, "b", "+2"),
    ])
    expect([...d.keys()]).toEqual([3])
  })
})
