import Papa from "papaparse"

import {
  IMPORT_COLUMNS,
  REQUIRED_COLUMNS,
  normalizeHeader,
  type ImportColumn,
  type RawRow,
} from "./columns"

export const MAX_FILE_BYTES = 5 * 1024 * 1024
export const MAX_ROWS = 2000

export type CsvReadError =
  | { kind: "too_large"; bytes: number }
  | { kind: "unreadable" }
  | { kind: "empty" }
  | { kind: "missing_columns"; columns: string[] }
  | { kind: "too_many_rows"; rows: number }

export type ParsedRow = {
  /** The row's number in a spreadsheet: the header is row 1. */
  rowNumber: number
  data: RawRow
}

export type CsvReadResult =
  | { ok: true; headers: string[]; rows: ParsedRow[] }
  | { ok: false; error: CsvReadError }

function hasNulByte(bytes: Uint8Array): boolean {
  const end = Math.min(bytes.length, 8192)
  for (let i = 0; i < end; i++) if (bytes[i] === 0) return true
  return false
}

/**
 * Decodes a CSV file's bytes: UTF-8 (strict), falling back to Windows-1250
 * (Croatian Excel's plain "CSV"). UTF-16 is read when it has a BOM. The BOM
 * is stripped. Returns `null` for binary files (e.g. an .xlsx renamed .csv).
 */
export function decodeCsvBytes(input: ArrayBuffer | Uint8Array): string | null {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  let text: string
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    text = new TextDecoder("utf-16le").decode(bytes)
  } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    text = new TextDecoder("utf-16be").decode(bytes)
  } else if (hasNulByte(bytes)) {
    return null
  } else {
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
    } catch {
      text = new TextDecoder("windows-1250").decode(bytes)
    }
  }
  return text.replace(/^﻿/, "")
}

/** Undoes the export's CSV-injection guard (`'=…` → `=…`), see `write.ts`. */
function unguard(value: string): string {
  return /^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value
}

const DELIMITERS = [",", ";", "\t"] as const

/**
 * Picks the delimiter from the header line: the candidate that appears most
 * often outside quotes (ties go to `,`, then `;`). Papa's own guess needs an
 * average of 2+ fields over the first rows, which a 2-column file with a
 * trailing empty line doesn't reach.
 */
function guessDelimiter(text: string): string {
  const header = text.split(/\r\n|\n|\r/).find((line) => line.trim() !== "") ?? ""
  const unquoted = header.replace(/"[^"]*"/g, "")
  let best: string = DELIMITERS[0]
  let bestCount = 0
  for (const delimiter of DELIMITERS) {
    const count = unquoted.split(delimiter).length - 1
    if (count > bestCount) {
      best = delimiter
      bestCount = count
    }
  }
  return best
}

function isBlankRecord(record: string[]): boolean {
  return record.every((cell) => cell.trim() === "")
}

/**
 * Parses CSV text with `,`, `;` or tab delimiters (detected from the
 * header line). Headers are matched
 * case-insensitively, ignoring surrounding spaces. Keeps only the import
 * columns; blank lines are skipped (row numbers still count them).
 */
export function parseCsv(text: string): CsvReadResult {
  const parsed = Papa.parse<string[]>(text, {
    delimiter: guessDelimiter(text),
    skipEmptyLines: false,
  })
  if (parsed.errors.some((e) => e.code === "MissingQuotes")) {
    return { ok: false, error: { kind: "unreadable" } }
  }

  const records = parsed.data
  const headerIndex = records.findIndex((r) => !isBlankRecord(r))
  if (headerIndex < 0) return { ok: false, error: { kind: "empty" } }

  const headers = records[headerIndex].map(normalizeHeader)
  const missing = REQUIRED_COLUMNS.filter((c) => !headers.includes(c))
  if (missing.length > 0) {
    return { ok: false, error: { kind: "missing_columns", columns: missing } }
  }

  const columnIndex = new Map<ImportColumn, number>()
  for (const column of IMPORT_COLUMNS) {
    const index = headers.indexOf(column)
    if (index >= 0) columnIndex.set(column as ImportColumn, index)
  }

  const rows: ParsedRow[] = []
  for (let i = headerIndex + 1; i < records.length; i++) {
    const record = records[i]
    if (isBlankRecord(record)) continue
    const data: RawRow = {}
    for (const [column, index] of columnIndex) {
      const value = record[index]
      if (value !== undefined && value !== "") data[column] = unguard(value)
    }
    rows.push({ rowNumber: i + 1, data })
  }

  if (rows.length === 0) return { ok: false, error: { kind: "empty" } }
  if (rows.length > MAX_ROWS) {
    return { ok: false, error: { kind: "too_many_rows", rows: rows.length } }
  }
  return { ok: true, headers, rows }
}

/** Size check + decode + parse: the whole read of an uploaded file. */
export function readCsvFile(input: ArrayBuffer | Uint8Array): CsvReadResult {
  if (input.byteLength > MAX_FILE_BYTES) {
    return { ok: false, error: { kind: "too_large", bytes: input.byteLength } }
  }
  const text = decodeCsvBytes(input)
  if (text === null) return { ok: false, error: { kind: "unreadable" } }
  return parseCsv(text)
}
