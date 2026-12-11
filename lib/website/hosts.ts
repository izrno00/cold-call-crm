/**
 * Host lists for the website classifier (PRD §7.4). Extend them here.
 *
 * Matching (see `hostMatches`):
 * - an entry with a dot (`facebook.com`) matches that host and its
 *   subdomains (`m.facebook.com`, `web.facebook.com`);
 * - an entry without a dot (`booksy`) matches that name under any TLD
 *   (`booksy.com`, `booksy.hr`, `pl.booksy.com`), as a whole label.
 */

export const FACEBOOK_HOSTS: readonly string[] = [
  "facebook.com",
  "fb.com",
  "m.facebook.com",
]

export const INSTAGRAM_HOSTS: readonly string[] = ["instagram.com", "instagr.am"]

export const SOCIAL_HOSTS: readonly string[] = [
  ...FACEBOOK_HOSTS,
  ...INSTAGRAM_HOSTS,
]

export const BOOKING_HOSTS: readonly string[] = [
  "zoyya",
  "lime-booking",
  "planator",
  "booksy",
  "fresha",
  "treatwell",
]

/** Directory listings count as "No website". */
export const DIRECTORY_HOSTS: readonly string[] = [
  "mojkvart.hr",
  "polomap",
  "goinfoweb",
]

/** Whether `host` (lower-case, no trailing dot) matches any entry. */
export function hostMatches(host: string, entries: readonly string[]): boolean {
  const labels = host.split(".")
  return entries.some((entry) => {
    if (entry.includes(".")) {
      return host === entry || host.endsWith(`.${entry}`)
    }
    // A whole label that isn't the TLD.
    return labels.slice(0, -1).includes(entry)
  })
}
