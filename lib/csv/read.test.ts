import { describe, expect, it } from "vitest"

import { MAX_ROWS, decodeCsvBytes, parseCsv, readCsvFile } from "./read"

const utf8 = (text: string) => new TextEncoder().encode(text)

/** Encodes ASCII + Croatian letters as Windows-1250. */
function windows1250(text: string): Uint8Array {
  const map: Record<string, number> = {
    č: 0xe8, ć: 0xe6, ž: 0x9e, š: 0x9a, đ: 0xf0,
    Č: 0xc8, Ć: 0xc6, Ž: 0x8e, Š: 0x8a, Đ: 0xd0,
  }
  return Uint8Array.from([...text].map((ch) => map[ch] ?? ch.charCodeAt(0)))
}

function utf16le(text: string): Uint8Array {
  const out = new Uint8Array(2 + text.length * 2)
  out[0] = 0xff
  out[1] = 0xfe
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    out[2 + i * 2] = code & 0xff
    out[3 + i * 2] = code >> 8
  }
  return out
}

function expectOk(result: ReturnType<typeof parseCsv>) {
  if (!result.ok) throw new Error(`expected ok, got ${JSON.stringify(result.error)}`)
  return result
}

describe("decodeCsvBytes", () => {
  it("decodes UTF-8 and strips the BOM", () => {
    expect(decodeCsvBytes(utf8("﻿name;phone\nČ;1"))).toBe("name;phone\nČ;1")
  })

  it("falls back to Windows-1250", () => {
    expect(decodeCsvBytes(windows1250("name\nčžćšđ ČŽĆŠĐ"))).toBe(
      "name\nčžćšđ ČŽĆŠĐ",
    )
  })

  it("reads UTF-16 with a BOM", () => {
    expect(decodeCsvBytes(utf16le("name\tphone\nŠ\t1"))).toBe("name\tphone\nŠ\t1")
  })

  it("returns null for binary files", () => {
    expect(decodeCsvBytes(Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]))).toBeNull()
  })

  it("accepts an ArrayBuffer", () => {
    expect(decodeCsvBytes(utf8("a,b").buffer as ArrayBuffer)).toBe("a,b")
  })
})

describe("parseCsv", () => {
  it("reads a comma file and keeps only import columns", () => {
    const r = expectOk(parseCsv('query,name,phone,cid\nq,Salon,+385 1,"1,55E+19"\n'))
    expect(r.headers).toEqual(["query", "name", "phone", "cid"])
    expect(r.rows).toEqual([{ rowNumber: 2, data: { name: "Salon", phone: "+385 1" } }])
  })

  it("reads a ; file with a BOM and decimal commas", () => {
    const text = decodeCsvBytes(utf8("﻿name;phone;rating\r\nSalon;099 1;4,2\r\n"))!
    const r = expectOk(parseCsv(text))
    expect(r.rows[0].data).toEqual({ name: "Salon", phone: "099 1", rating: "4,2" })
  })

  it("reads a tab-separated file", () => {
    const r = expectOk(parseCsv("name\tphone\nSalon\t099 1\n"))
    expect(r.rows[0].data).toEqual({ name: "Salon", phone: "099 1" })
  })

  it("reads a Windows-1250 file with č/ž end to end", () => {
    const r = readCsvFile(windows1250("name;phone;city\nFrizerski salon Ježić;099 1;Čakovec\n"))
    expect(expectOk(r).rows[0].data).toEqual({
      name: "Frizerski salon Ježić",
      phone: "099 1",
      city: "Čakovec",
    })
  })

  it("matches headers case-insensitively, ignoring spaces", () => {
    const r = expectOk(parseCsv(" Name ,PHONE, Website\nSalon,1,salon.hr\n"))
    expect(r.rows[0].data).toEqual({ name: "Salon", phone: "1", website: "salon.hr" })
  })

  it("skips blank lines but keeps spreadsheet row numbers", () => {
    const r = expectOk(parseCsv("name,phone\n\nA,1\n,\n  \nB,2\n\n"))
    expect(r.rows.map((x) => [x.rowNumber, x.data.name])).toEqual([
      [3, "A"],
      [6, "B"],
    ])
  })

  it("counts a quoted multi-line cell as one row", () => {
    const r = expectOk(parseCsv('name,phone\n"Salon\nKod Ive",1\nB,2\n'))
    expect(r.rows.map((x) => x.rowNumber)).toEqual([2, 3])
    expect(r.rows[0].data.name).toBe("Salon\nKod Ive")
  })

  it("reads short rows without failing", () => {
    const r = expectOk(parseCsv("name,phone,city\nSalon,1\n"))
    expect(r.rows[0].data).toEqual({ name: "Salon", phone: "1" })
  })

  it("strips the export's formula guard", () => {
    const r = expectOk(parseCsv("name;phone\n'=SUM(A1);'-x\n'Salon;1\n"))
    expect(r.rows[0].data).toEqual({ name: "=SUM(A1)", phone: "-x" })
    expect(r.rows[1].data.name).toBe("'Salon")
  })

  it("reports missing required columns by name", () => {
    expect(parseCsv("name,website\nSalon,x\n")).toEqual({
      ok: false,
      error: { kind: "missing_columns", columns: ["phone"] },
    })
    expect(parseCsv("foo;bar\n1;2\n")).toEqual({
      ok: false,
      error: { kind: "missing_columns", columns: ["name", "phone"] },
    })
  })

  it("reports an empty file", () => {
    expect(parseCsv("")).toEqual({ ok: false, error: { kind: "empty" } })
    expect(parseCsv("\n\n")).toEqual({ ok: false, error: { kind: "empty" } })
    expect(parseCsv("name,phone\n")).toEqual({ ok: false, error: { kind: "empty" } })
  })

  it("reports an unterminated quote as unreadable", () => {
    expect(parseCsv('name,phone\n"Salon,1\nB,2\n')).toEqual({
      ok: false,
      error: { kind: "unreadable" },
    })
  })

  it(`accepts ${MAX_ROWS} rows and rejects more`, () => {
    const file = (n: number) =>
      "name,phone\n" + Array.from({ length: n }, (_, i) => `S${i},${i}`).join("\n")
    expect(expectOk(parseCsv(file(MAX_ROWS))).rows).toHaveLength(MAX_ROWS)
    expect(parseCsv(file(MAX_ROWS + 1))).toEqual({
      ok: false,
      error: { kind: "too_many_rows", rows: MAX_ROWS + 1 },
    })
  })
})

describe("readCsvFile", () => {
  it("rejects files over 5 MB", () => {
    const big = new Uint8Array(5 * 1024 * 1024 + 1)
    expect(readCsvFile(big)).toEqual({
      ok: false,
      error: { kind: "too_large", bytes: big.byteLength },
    })
  })

  it("rejects binary files as unreadable", () => {
    expect(readCsvFile(Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0, 0]))).toEqual({
      ok: false,
      error: { kind: "unreadable" },
    })
  })
})
