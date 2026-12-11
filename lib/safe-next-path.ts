const FALLBACK = "/dashboard"

/**
 * Only same-site relative paths are allowed as a redirect target (e.g. the
 * `?next=` param after login). Anything else falls back to the dashboard.
 */
export function safeNextPath(next: unknown): string {
  if (typeof next !== "string" || next.length === 0) return FALLBACK
  // Must be a path on this site: "/x", not "//host", "/\host" or "https://…".
  if (!next.startsWith("/")) return FALLBACK
  if (next.startsWith("//") || next.startsWith("/\\")) return FALLBACK
  // Control characters (tabs, newlines) are stripped by URL parsers and can
  // turn "/\t/evil" into "//evil".
  if (/[\u0000-\u001f\u007f]/.test(next)) return FALLBACK
  return next
}
