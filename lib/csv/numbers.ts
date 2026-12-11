/**
 * Parses a number written with a decimal comma or point: `4,2`, `4.2`,
 * `1.234,5`, `1 234,5`. The last separator is the decimal one. Returns
 * `null` for empty or non-numeric input.
 */
export function parseDecimal(raw: string | null | undefined): number | null {
  if (!raw) return null
  let text = raw.replace(/[\s  ]/g, "")
  if (!text) return null
  const comma = text.lastIndexOf(",")
  const dot = text.lastIndexOf(".")
  if (comma >= 0 && dot >= 0) {
    // The later one is the decimal separator; drop the thousands one.
    text =
      comma > dot
        ? text.replace(/\./g, "").replace(",", ".")
        : text.replace(/,/g, "")
  } else if (comma >= 0) {
    if (text.indexOf(",") !== comma) return null
    text = text.replace(",", ".")
  }
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(text)) return null
  const value = Number(text)
  return Number.isFinite(value) ? value : null
}

const INT4_MAX = 2_147_483_647

/** A non-negative whole number (`82`, `82,0`, `1.234` is rejected). */
export function parseCount(raw: string | null | undefined): number | null {
  const value = parseDecimal(raw)
  if (value === null || value < 0 || !Number.isInteger(value)) return null
  return value <= INT4_MAX ? value : null
}

/** `4.2` → `"4,2"`; integers stay as they are. */
export function formatDecimal(value: number): string {
  return String(value).replace(".", ",")
}
