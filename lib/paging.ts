/** Far beyond any real list; keeps the offset a sane number. */
const MAX_PAGE = 100_000

/** A page number as `searchParams` gives it. Missing or broken values are page 1. */
export function parsePage(value: string | string[] | undefined): number {
  const page = Array.isArray(value) ? value[0] : value
  return page && /^[1-9]\d{0,8}$/.test(page) ? Math.min(Number(page), MAX_PAGE) : 1
}

/** Number of pages, at least one. */
export function pagesFor(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize))
}
