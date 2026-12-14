import { PageLinks } from "@/components/page-links"
import { goToPage, pageCount, pageRange, type LeadView } from "@/lib/leads/view"

/** The page links of a lead table. The selection and an open Undo toast survive a page change. */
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
  return (
    <PageLinks
      page={view.page}
      pages={pageCount(total, view.shift)}
      range={pageRange(view, total)}
      total={total}
      href={(page) => href(goToPage(view, page, left))}
      onNavigate={(page) => onNavigate(goToPage(view, page, left))}
    />
  )
}
