/** Money is EUR only for now; the locale decides the separators (Tech.md §8). */
export const DEFAULT_CURRENCY = "EUR"
export const DEFAULT_LOCALE = "hr-HR"

/** `1234.5` → "1.234,50 €" (hr-HR). Amounts come from `numeric` columns. */
export function formatMoney(
  amount: number,
  { currency = DEFAULT_CURRENCY, locale = DEFAULT_LOCALE } = {},
): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(amount)
}
