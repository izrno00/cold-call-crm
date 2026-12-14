import { RiArrowLeftSLine, RiArrowRightSLine } from "@remixicon/react"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
} from "@/components/ui/pagination"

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
 * `PaginationLink` is a plain `<a>`), so the page's state survives a page
 * change.
 */
export function PageLinks({
  page,
  pages,
  range,
  total,
  href,
  onNavigate,
}: {
  page: number
  pages: number
  /** The rows on this page, 1-based; null when there are none. */
  range: { from: number; to: number } | null
  total: number
  href: (page: number) => string
  /** The same navigation, in the view's own transition, which dims the rows while the page loads. */
  onNavigate: (page: number) => void
}) {
  function pageLink(target: number, props: React.ComponentProps<typeof Button>) {
    return (
      <Button
        variant="ghost"
        {...props}
        nativeButton={false}
        render={
          <Link
            href={href(target)}
            aria-current={target === page ? "page" : undefined}
            onNavigate={(event) => {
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
            {page > 1 && (
              <PaginationItem>
                {pageLink(page - 1, {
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
            {visiblePages(page, pages).map((n, i) => (
              <PaginationItem key={n === "gap" ? `gap-${i}` : n}>
                {n === "gap" ? (
                  <PaginationEllipsis />
                ) : (
                  pageLink(n, {
                    size: "icon",
                    variant: n === page ? "outline" : "ghost",
                    "aria-label": `Page ${n}`,
                    children: n,
                  })
                )}
              </PaginationItem>
            ))}
            {page < pages && (
              <PaginationItem>
                {pageLink(page + 1, {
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
