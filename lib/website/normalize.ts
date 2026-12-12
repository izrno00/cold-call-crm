/** Query params that only track the click and are dropped from stored URLs. */
const TRACKING_PARAMS: ReadonlySet<string> = new Set([
  "igsh",
  "igshid",
  "fbclid",
  "gclid",
  "mibextid",
])

const MAX_DECODE_PASSES = 2

function isTrackingParam(key: string): boolean {
  const k = key.toLowerCase()
  return k.startsWith("utm_") || TRACKING_PARAMS.has(k)
}

/**
 * Percent-decodes until the value is stable (at most 2 passes). Outscraper
 * exports encode `?`/`=` in the path (`profile.php%3Fid%3D…`) and sometimes
 * encode twice (`Mati%25C4%2587`). A malformed sequence stops decoding.
 */
function decodeRepeatedly(value: string): string {
  let current = value
  for (let i = 0; i < MAX_DECODE_PASSES; i++) {
    let next: string
    try {
      next = decodeURIComponent(current)
    } catch {
      break
    }
    if (next === current) break
    current = next
  }
  return current
}

/** A public host name: dotted, letters/digits/hyphens, alphabetic TLD. */
export function isPlausibleHost(host: string): boolean {
  if (!/^[a-z0-9.-]+$/.test(host)) return false
  const labels = host.split(".")
  if (labels.length < 2 || labels.some((l) => l === "")) return false
  const tld = labels[labels.length - 1]
  return /^[a-z]{2,}$/.test(tld) || tld.startsWith("xn--")
}

/**
 * Cleans a URL from a CSV cell: trims, percent-decodes (≤ 2 passes), adds
 * `https://` when the scheme is missing, drops tracking params (`utm_*`,
 * `igsh`, `fbclid`, …). Returns `null` for anything that isn't a plausible
 * http(s) URL with a public host name, or that carries credentials.
 */
export function cleanUrl(raw: string | null | undefined): string | null {
  if (!raw) return null
  let value = decodeRepeatedly(raw.trim()).trim()
  if (!value) return null

  if (value.startsWith("//")) {
    value = `https:${value}`
  } else if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    value = `https://${value}`
  }

  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null

  url.hostname = url.hostname.replace(/\.$/, "")
  if (!isPlausibleHost(url.hostname)) return null

  // `mailto:a@b.hr` with https:// added parses as credentials + host `b.hr`.
  if (url.username || url.password) return null

  const tracking = [...url.searchParams.keys()].filter(isTrackingParam)
  if (tracking.length > 0) {
    for (const key of tracking) url.searchParams.delete(key)
    if ([...url.searchParams.keys()].length === 0) url.search = ""
  }

  return url.href
}

/**
 * Lower-case host without `www.` and without the path, e.g.
 * `https://www.Salon.hr/kontakt` → `salon.hr`. Used for audit matching.
 */
export function normalizeDomain(url: string | null | undefined): string | null {
  const cleaned = cleanUrl(url)
  if (!cleaned) return null
  return new URL(cleaned).hostname.replace(/^www\./, "")
}
