import {
  getCountries,
  isSupportedCountry,
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js/min"

export const DEFAULT_PHONE_COUNTRY: CountryCode = "HR"

/** Local names that `Intl.DisplayNames` (English) doesn't produce. */
const COUNTRY_ALIASES: Record<string, CountryCode> = {
  hrvatska: "HR",
  "bosna i hercegovina": "BA",
  "bosnia and herzegovina": "BA",
  srbija: "RS",
  slovenija: "SI",
  "crna gora": "ME",
  "united states of america": "US",
  usa: "US",
  uk: "GB",
}

let countryNames: Map<string, CountryCode> | null = null

function countryByName(name: string): CountryCode | null {
  if (!countryNames) {
    countryNames = new Map(Object.entries(COUNTRY_ALIASES))
    const display = new Intl.DisplayNames(["en"], { type: "region" })
    for (const code of getCountries()) {
      const label = display.of(code)
      if (label) countryNames.set(label.toLowerCase(), code)
    }
  }
  return countryNames.get(name) ?? null
}

/**
 * Resolves an ISO-2 code (`HR`, `hr`) or an English country name
 * (`Croatia`) to a supported country, falling back to HR.
 */
export function resolvePhoneCountry(country?: string | null): CountryCode {
  const value = country?.trim()
  if (!value) return DEFAULT_PHONE_COUNTRY
  const upper = value.toUpperCase()
  if (upper.length === 2 && isSupportedCountry(upper)) return upper
  return countryByName(value.toLowerCase()) ?? DEFAULT_PHONE_COUNTRY
}

/**
 * Normalizes a phone to E.164 (`+385997838140`) for the duplicate check,
 * using `country` for numbers without a `+` (default HR). When the cell
 * holds several numbers (`,` or `;` separated), the first valid one wins.
 * Returns `null` if nothing valid is found.
 */
export function normalizePhone(
  raw: string | null | undefined,
  country?: string | null,
): string | null {
  if (!raw?.trim()) return null
  const region = resolvePhoneCountry(country)
  for (const part of raw.split(/[,;]/)) {
    if (!part.trim()) continue
    const parsed = parsePhoneNumberFromString(part, region)
    if (parsed?.isValid()) return parsed.number
  }
  return null
}
