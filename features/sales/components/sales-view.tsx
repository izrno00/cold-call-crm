"use client"

import { RiMoneyEuroCircleLine } from "@remixicon/react"
import { useRouter } from "next/navigation"
import { useOptimistic, useTransition } from "react"

import { MonthSelect } from "@/components/month-select"
import { PageLinks } from "@/components/page-links"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { useRefreshOnReturn } from "@/hooks/use-refresh-on-return"
import { ALL_TIME, monthLabel } from "@/lib/months"
import { SALES_PAGE_SIZE, salesPageCount, salesSearch, type SalesView as View } from "@/lib/sales/view"
import { cn } from "@/lib/utils"

import type { SaleRow, SalesTotals } from "../queries"
import { SalesList } from "./sales-list"
import { SalesTotalsCards } from "./sales-totals"

/** The admin's sales of a month, or of all time, with their totals (PRD §9.5). */
export function SalesView({
  view,
  months,
  sales,
  totals,
  userId,
  timezone,
  today,
}: {
  view: View
  /** The months that can be picked, newest first. */
  months: readonly string[]
  sales: readonly SaleRow[]
  totals: SalesTotals
  userId: string
  timezone: string
  /** Today in `timezone`: its month is the default one. */
  today: string
}) {
  const router = useRouter()
  useRefreshOnReturn()
  const [loading, startLoading] = useTransition()
  // The Select shows a pick at once, before the sales arrive.
  const [month, setMonth] = useOptimistic(view.month)

  const href = (next: View) => `/admin/sales${salesSearch(next, today)}`

  function navigate(next: View, scroll: boolean) {
    startLoading(() => {
      setMonth(next.month)
      router.push(href(next), { scroll })
    })
  }

  const offset = (view.page - 1) * SALES_PAGE_SIZE

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthSelect
          label="Month of the sale"
          value={month}
          months={months}
          allTime
          onChange={(value) => navigate({ month: value, page: 1 }, false)}
        />
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {totals.sales} {totals.sales === 1 ? "sale" : "sales"}
        </p>
      </div>
      <div
        aria-busy={loading}
        className={cn("flex flex-col gap-4 transition-opacity", loading && "opacity-50")}
      >
        <SalesTotalsCards totals={totals} />
        <SalesList
          sales={sales}
          userId={userId}
          timezone={timezone}
          empty={
            <Empty className="border border-dashed">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <RiMoneyEuroCircleLine aria-hidden />
                </EmptyMedia>
                <EmptyTitle>
                  {view.month === ALL_TIME ? "No sales yet" : `No sales in ${monthLabel(view.month)}`}
                </EmptyTitle>
                <EmptyDescription>Leads you mark as Sold show up here.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          }
        >
          <PageLinks
            page={view.page}
            pages={salesPageCount(totals.sales)}
            range={{ from: offset + 1, to: offset + sales.length }}
            total={totals.sales}
            href={(page) => href({ ...view, page })}
            onNavigate={(page) => navigate({ ...view, page }, true)}
          />
        </SalesList>
      </div>
    </div>
  )
}
