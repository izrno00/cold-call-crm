import { RiArrowLeftSLine, RiArrowRightSLine } from "@remixicon/react"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
} from "@/components/ui/pagination"
import { goToPage, pageCount, pageRange, type LeadView } from "@/lib/leads/view"

/** Page numbers to show: first, last, and one either side of the current. */
function visiblePages(page: number, pages: number): (number | "gap")[] {
  const set = new Set([1, pages, page - 1, page, page + 1])
  const sorted = [...set].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b)
  const out: (number | "gap")[] = []
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) out.push("gap")
    out.push(n)
  })
  return out
}

/**
 * "51–100 of 143" and the page links. They are in-app links (the generated
 * `PaginationLink` is a plain `<a>`), so the selection and an open Undo toast
 * survive a page change.
 */
export function LeadsPagination({
  view,
  total,
  left,
  href,
  onNavigate,
}: {
  view: LeadView
  total: number
  /** Rows on this page that no longer match the filter. */
  left: number
  href: (view: LeadView) => string
  onNavigate: (view: LeadView) => void
}) {
  const pages = pageCount(total, view.shift)
  const range = pageRange(view, total)

  function pageLink(page: number, props: React.ComponentProps<typeof Button>) {
    const target = goToPage(view, page, left)
    return (
      <Button
        variant="ghost"
        {...props}
        nativeButton={false}
        render={
          <Link
            href={href(target)}
            aria-current={page === view.page ? "page" : undefined}
            onNavigate={(event) => {
              // The same navigation, but in the view's transition, which dims
              // the table while the page loads.
              event.preventDefault()
              onNavigate(target)
            }}
          />
        }
      />
    )
  }

  return (
    <div className="flex flex-col items-center gap-2">
      {range && (
        <p className="text-sm text-muted-foreground">
          {range.from}–{range.to} of {total}
        </p>
      )}
      {pages > 1 && (
        <Pagination>
          <PaginationContent>
            {view.page > 1 && (
              <PaginationItem>
                {pageLink(view.page - 1, {
                  "aria-label": "Go to previous page",
                  children: (
                    <>
                      <RiArrowLeftSLine aria-hidden data-icon="inline-start" />
                      <span className="hidden sm:block">Previous</span>
                    </>
                  ),
                })}
              </PaginationItem>
            )}
            {visiblePages(view.page, pages).map((n, i) => (
              <PaginationItem key={n === "gap" ? `gap-${i}` : n}>
                {n === "gap" ? (
                  <PaginationEllipsis />
                ) : (
                  pageLink(n, {
                    size: "icon",
                    variant: n === view.page ? "outline" : "ghost",
                    "aria-label": `Page ${n}`,
                    children: n,
                  })
                )}
              </PaginationItem>
            ))}
            {view.page < pages && (
              <PaginationItem>
                {pageLink(view.page + 1, {
                  "aria-label": "Go to next page",
                  children: (
                    <>
                      <span className="hidden sm:block">Next</span>
                      <RiArrowRightSLine aria-hidden data-icon="inline-end" />
                    </>
                  ),
                })}
              </PaginationItem>
            )}
          </PaginationContent>
        </Pagination>
      )}
    </div>
  )
}
