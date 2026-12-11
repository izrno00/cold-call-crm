import { formatDecimal } from "./numbers"

export const CSV_DELIMITER = ";"
const BOM = "﻿"
const EOL = "\r\n"

export type CsvValue = string | number | boolean | null | undefined | object

/**
 * CSV-injection guard: a value that a spreadsheet would run as a formula
 * gets a leading `'`. That's one starting with `=`, `@`, a tab or a CR, or
 * with `+`/`-` not followed by a digit (so `+385 99 …` and `-5` stay as
 * they are). `read.ts` strips the `'` again on import.
 */
export function guardFormula(value: string): string {
  return /^([=@\t\r]|[+-](?!\d))/.test(value) ? `'${value}` : value
}

function formatCell(value: CsvValue): string {
  if (value === null || value === undefined) return ""
  if (typeof value === "number") {
    return Number.isFinite(value) ? formatDecimal(value) : ""
  }
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE"
  const text = typeof value === "string" ? value : JSON.stringify(value)
  const guarded = guardFormula(text)
  // Commas are quoted too, so re-importing can't mistake them for the delimiter.
  return /[;,"\r\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded
}

/**
 * Builds a CSV for Excel in Croatian/European locales: `;` delimiter,
 * `\r\n` line endings, a UTF-8 BOM, decimal commas, quoting where needed,
 * and the formula-injection guard. Objects (e.g. working hours) are written
 * as JSON.
 */
export function toCsv(
  columns: readonly string[],
  rows: readonly Record<string, CsvValue>[],
): string {
  const lines = [columns.map((c) => formatCell(c)).join(CSV_DELIMITER)]
  for (const row of rows) {
    lines.push(columns.map((c) => formatCell(row[c])).join(CSV_DELIMITER))
  }
  return BOM + lines.join(EOL) + EOL
}
