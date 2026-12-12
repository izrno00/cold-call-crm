/**
 * Letter map for the lead search. The same two strings are in the
 * `leads.search_key` migration (`translate(…)`), so both sides fold text the
 * same way. Change them together: `search.test.ts` compares the two.
 */
export const FOLD_FROM =
  "čćçċđďšśşșžźżàáâãäåāăąèéêëēėęěìíîïīįıłľĺñńňòóôõöøōőŕřßťţțùúûüūůűųýÿ"
export const FOLD_TO =
  "ccccddsssszzzaaaaaaaaaeeeeeeeeiiiiiiilllnnnoooooooorrstttuuuuuuuuyy"

const FOLD = new Map([...FOLD_FROM].map((c, i) => [c, FOLD_TO[i]]))

/** Longest search text that is used; the rest is ignored. */
export const SEARCH_MAX = 100

/** Lower-cases and folds accents: "Ćosić" → "cosic". */
export function foldText(value: string): string {
  return [...value.normalize("NFC").toLowerCase()]
    .map((c) => FOLD.get(c) ?? c)
    .join("")
}

/** Trims, collapses spaces, drops control characters and caps the length. */
export function cleanQuery(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/[\u0000-\u001f\u007f\s]+/g, " ")
    .trim()
    .slice(0, SEARCH_MAX)
    .trim()
}

/** Only digits and the characters people put between them. */
const PHONE_LIKE = /^[\d\s+()./-]+$/

/**
 * The `ilike` pattern to match against `leads.search_key`, or `null` for an
 * empty search. A phone-like search with 3+ digits matches on digits without
 * leading zeros, so `099 783`, `+385 99 783` and `00385 99` all find
 * +385 99 783 8140.
 */
export function searchPattern(query: string): string | null {
  const clean = cleanQuery(query)
  if (!clean) return null
  if (PHONE_LIKE.test(clean)) {
    const digits = clean.replace(/\D/g, "")
    const significant = digits.replace(/^0+/, "")
    if (digits.length >= 3 && significant) return `%${significant}%`
  }
  const escaped = foldText(clean)
    .replace(/[\\%_]/g, "\\$&")
    // PostgREST reads `*` as `%` and has no escape for it, so match any one
    // character instead.
    .replace(/\*/g, "_")
  return `%${escaped}%`
}
