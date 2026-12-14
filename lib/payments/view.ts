import { pagesFor, parsePage } from "../paging"

/** Rows per page, for the sales and for the payment history. */
export const PAYMENTS_PAGE_SIZE = 50

/** What the caller's Payments page shows: a page of each table. It lives in the URL. */
export type PaymentsView = { sales: number; history: number }

/** Reads a view from the URL. Unknown or broken values are page 1. */
export function parsePaymentsView(
  params: Record<string, string | string[] | undefined>,
): PaymentsView {
  return { sales: parsePage(params.sales), history: parsePage(params.history) }
}

/** The view as a query string, or "" for the first page of both. */
export function paymentsSearch(view: PaymentsView): string {
  const params = new URLSearchParams()
  if (view.sales > 1) params.set("sales", String(view.sales))
  if (view.history > 1) params.set("history", String(view.history))
  const search = params.toString()
  return search ? `?${search}` : ""
}

export function paymentsPageCount(total: number): number {
  return pagesFor(total, PAYMENTS_PAGE_SIZE)
}
