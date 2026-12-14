import { parseDecimal } from "./csv/numbers"

/** What a `numeric(12, 2)` column holds. */
export const AMOUNT_MAX = 9_999_999_999.99

export type AmountResult = { ok: true; value: number } | { ok: false; error: string }

/**
 * An amount in euros as typed: `1200`, `1200.50`, `1.200,50`, `1 200,5`,
 * `1.200` (a lone point followed by three digits is a thousands separator, as
 * in Croatian), with an optional € sign. At most 2 decimals, and above 0
 * unless `allowZero`. `name` is what the messages call it ("sale amount").
 */
export function parseAmount(
  text: string,
  { name = "amount", allowZero = false }: { name?: string; allowZero?: boolean } = {},
): AmountResult {
  const cleaned = text.replace(/€|eur\b/gi, "").trim()
  if (!cleaned) return { ok: false, error: `Enter the ${name}.` }

  const grouped = /^\d{1,3}(\.\d{3})+$/.test(cleaned) ? cleaned.replace(/\./g, "") : cleaned
  const value = parseDecimal(grouped)
  if (value === null || value < 0) {
    return { ok: false, error: "Enter an amount like 1200 or 1.200,50." }
  }
  if (value === 0 && !allowZero) return { ok: false, error: `The ${name} must be more than 0.` }
  if (Math.abs(value * 100 - Math.round(value * 100)) > 1e-6) {
    return { ok: false, error: "Use at most 2 decimals." }
  }
  if (value > AMOUNT_MAX) return { ok: false, error: `The ${name} is too high.` }
  return { ok: true, value: Math.round(value * 100) / 100 }
}

/** A stored amount for an input: `1200` → "1200", `1200.5` → "1200,50", and "" when there is none. */
export function amountToText(amount: number | null): string {
  if (amount === null) return ""
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2).replace(".", ",")
}
