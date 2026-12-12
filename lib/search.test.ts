import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

import { cleanQuery, FOLD_FROM, FOLD_TO, foldText, searchPattern } from "./search"

describe("fold map", () => {
  it("maps every letter to exactly one plain letter", () => {
    expect([...FOLD_FROM]).toHaveLength(FOLD_TO.length)
    expect(new Set(FOLD_FROM).size).toBe(FOLD_TO.length)
    expect(FOLD_TO).toMatch(/^[a-z]+$/)
  })

  it("agrees with Unicode decomposition", () => {
    const noDecomposition: Record<string, string> = { đ: "d", ı: "i", ł: "l", ø: "o", ß: "s" }
    for (const [i, c] of [...FOLD_FROM].entries()) {
      const plain = noDecomposition[c] ?? c.normalize("NFD")[0]
      expect(`${c}=${FOLD_TO[i]}`).toBe(`${c}=${plain}`)
    }
  })

  it("is the same as in the search_key migration", () => {
    const sql = readFileSync(
      new URL("../supabase/migrations/20261211200000_leads_search_key.sql", import.meta.url),
      "utf8",
    )
    expect(sql).toContain(`'${FOLD_FROM}'`)
    expect(sql).toContain(`'${FOLD_TO}'`)
  })
})

describe("foldText", () => {
  it("lower-cases and removes accents", () => {
    expect(foldText("ĆOSIĆ Žiđe Štefica")).toBe("cosic zide stefica")
    expect(foldText("Müller & Señor")).toBe("muller & senor")
  })

  it("folds decomposed letters too", () => {
    expect(foldText("Ćosić".normalize("NFD"))).toBe("cosic")
  })
})

describe("cleanQuery", () => {
  it("trims, collapses spaces and drops control characters", () => {
    expect(cleanQuery("  ana \t\u0000 salon ")).toBe("ana salon")
    expect(cleanQuery(null)).toBe("")
    expect(cleanQuery("a".repeat(150))).toHaveLength(100)
  })
})

describe("searchPattern", () => {
  it("is null for an empty search", () => {
    expect(searchPattern("")).toBeNull()
    expect(searchPattern("   ")).toBeNull()
  })

  it("folds text", () => {
    expect(searchPattern("Ćosić")).toBe("%cosic%")
  })

  it("finds a phone however it is typed", () => {
    const key = "gt detailing  385997838140 385997838140"
    for (const q of ["099 783", "+385 99 783", "00385 99", "099/783-8140", "(099) 783"]) {
      const pattern = searchPattern(q)!
      expect(key).toContain(pattern.slice(1, -1))
    }
    expect(searchPattern("099 783")).toBe("%99783%")
    expect(searchPattern("00385 99")).toBe("%38599%")
  })

  it("treats short numbers, zeros and mixed text as text", () => {
    expect(searchPattern("24")).toBe("%24%")
    expect(searchPattern("09")).toBe("%09%")
    expect(searchPattern("000")).toBe("%000%")
    expect(searchPattern("Studio 099")).toBe("%studio 099%")
  })

  it("escapes wildcards", () => {
    expect(searchPattern("100%")).toBe("%100\\%%")
    expect(searchPattern("a_b\\c")).toBe("%a\\_b\\\\c%")
    expect(searchPattern("a*b")).toBe("%a_b%")
  })
})
