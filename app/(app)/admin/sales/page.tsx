import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Suspense } from "react"

import { PageHeader } from "@/components/page-header"
import { Skeleton } from "@/components/ui/skeleton"
import { SalesView } from "@/features/sales/components/sales-view"
import { getFirstSaleDay, getSalesTotals, listSales } from "@/features/sales/queries"
import { requireAdmin } from "@/lib/auth"
import { ALL_TIME, monthOf, monthsSince } from "@/lib/months"
import { parseSalesView, salesPageCount, salesSearch } from "@/lib/sales/view"
import { serverNow } from "@/lib/server-now"
import { todayIn } from "@/lib/time"

export const metadata: Metadata = { title: "Sales" }

export default function AdminSalesPage({ searchParams }: PageProps<"/admin/sales">) {
  return (
    <>
      <PageHeader title="Sales" description="Sales and commission, by the month of the sale." />
      <Suspense fallback={<SalesSkeleton />}>
        <SalesContent searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function SalesContent({ searchParams }: Pick<PageProps<"/admin/sales">, "searchParams">) {
  const user = await requireAdmin()
  const today = todayIn(new Date(await serverNow()), user.timezone)
  const view = parseSalesView(await searchParams, today)
  const [sales, totals, firstDay] = await Promise.all([
    listSales(view),
    getSalesTotals(view.month),
    getFirstSaleDay(),
  ])

  // A page past the end (e.g. after cancelling a sale) goes to the last page.
  if (sales.length === 0 && view.page > 1) {
    redirect(`/admin/sales${salesSearch({ ...view, page: salesPageCount(totals.sales) }, today)}`)
  }

  // From the first sale on, and always the month on screen.
  const months = [firstDay && monthOf(firstDay), view.month !== ALL_TIME && view.month]
  const first = months.filter((month) => !!month).sort()[0]
  return (
    <SalesView
      view={view}
      months={monthsSince(first || monthOf(today), today)}
      sales={sales}
      totals={totals}
      userId={user.id}
      timezone={user.timezone}
      today={today}
    />
  )
}

function SalesSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-9 w-full sm:w-52" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {[0, 1, 2, 3].map((card) => (
          <Skeleton key={card} className="h-20 w-full rounded-4xl" />
        ))}
      </div>
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-full" />
    </div>
  )
}
