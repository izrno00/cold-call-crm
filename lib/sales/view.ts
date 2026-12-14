import { monthOf, parseMonth, type MonthFilter } from "../months"
import { pagesFor, parsePage } from "../paging"

export const SALES_PAGE_SIZE = 50

/** What the Sales page shows. It lives in the URL. */
export type SalesView = { month: MonthFilter; page: number }

/** Reads a view from the URL. Unknown or broken values are the defaults. */
export function parseSalesView(
  params: Record<string, string | string[] | undefined>,
  today: string,
): SalesView {
  return { month: parseMonth(params.month, today), page: parsePage(params.page) }
}

/** The view as a query string, or "" for the current month's first page. */
export function salesSearch(view: SalesView, today: string): string {
  const params = new URLSearchParams()
  if (view.month !== monthOf(today)) params.set("month", view.month)
  if (view.page > 1) params.set("page", String(view.page))
  const search = params.toString()
  return search ? `?${search}` : ""
}

export function salesPageCount(total: number): number {
  return pagesFor(total, SALES_PAGE_SIZE)
}
