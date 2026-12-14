import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Suspense } from "react"

import { PageHeader } from "@/components/page-header"
import { Skeleton } from "@/components/ui/skeleton"
import { PaymentsView } from "@/features/payments/components/payments-view"
import {
  countPayments,
  getCommissionTotals,
  listCommissions,
  listPayments,
} from "@/features/payments/queries"
import { getCurrentUser } from "@/lib/auth"
import { parsePaymentsView, paymentsPageCount, paymentsSearch } from "@/lib/payments/view"

export const metadata: Metadata = { title: "Payments" }

export default function PaymentsPage({ searchParams }: PageProps<"/payments">) {
  return (
    <>
      <PageHeader title="Payments" description="Your commission, payments and amount owed." />
      <Suspense fallback={<PaymentsSkeleton />}>
        <PaymentsContent searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function PaymentsContent({ searchParams }: Pick<PageProps<"/payments">, "searchParams">) {
  const user = await getCurrentUser()
  // The admin earns no commission.
  if (user.role === "admin") redirect("/admin/sales")

  const view = parsePaymentsView(await searchParams)
  const [totals, commissions, payments, paymentCount] = await Promise.all([
    getCommissionTotals(user.id),
    listCommissions(user.id, view.sales),
    listPayments(user.id, view.history),
    countPayments(user.id),
  ])

  // A page past the end goes to the last one.
  const last = {
    sales: Math.min(view.sales, paymentsPageCount(totals.sales)),
    history: Math.min(view.history, paymentsPageCount(paymentCount)),
  }
  if (last.sales !== view.sales || last.history !== view.history) {
    redirect(`/payments${paymentsSearch(last)}`)
  }

  return (
    <PaymentsView
      view={view}
      totals={totals}
      commissions={commissions}
      payments={payments}
      paymentCount={paymentCount}
    />
  )
}

function PaymentsSkeleton() {
  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <Skeleton className="col-span-2 h-20 w-full rounded-4xl sm:col-span-1" />
        <Skeleton className="h-20 w-full rounded-4xl" />
        <Skeleton className="h-20 w-full rounded-4xl" />
      </div>
      {[0, 1].map((table) => (
        <div key={table} className="flex flex-col gap-3">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ))}
    </div>
  )
}
