/** Same rule as the `profiles_username_format` check in the database. */
export const USERNAME_PATTERN = /^[a-z0-9_.-]{3,30}$/

export const USERNAME_HINT = "3–30 characters: a–z, 0–9, _ . -"

/** Usernames are stored lower-case and without surrounding spaces. */
export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase()
}

export function isValidUsername(value: string): boolean {
  return USERNAME_PATTERN.test(normalizeUsername(value))
}
