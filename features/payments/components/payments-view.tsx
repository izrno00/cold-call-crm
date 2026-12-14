"use client"

import { RiWallet3Line } from "@remixicon/react"
import { useRouter } from "next/navigation"
import { useTransition } from "react"

import { MoneyCard } from "@/components/money-card"
import { PageLinks } from "@/components/page-links"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { useRefreshOnReturn } from "@/hooks/use-refresh-on-return"
import type { CommissionTotals } from "@/lib/payments/totals"
import {
  PAYMENTS_PAGE_SIZE,
  paymentsPageCount,
  paymentsSearch,
  type PaymentsView as View,
} from "@/lib/payments/view"
import { cn } from "@/lib/utils"

import type { CommissionRow, PaymentRow } from "../queries"
import { CommissionsTable } from "./commissions-table"
import { PaymentHistory } from "./payment-history"

/** A caller's earnings: the totals, their sales and the payments they got (PRD §10). */
export function PaymentsView({
  view,
  totals,
  commissions,
  payments,
  paymentCount,
}: {
  view: View
  totals: CommissionTotals
  commissions: readonly CommissionRow[]
  payments: readonly PaymentRow[]
  /** On all pages of the history. */
  paymentCount: number
}) {
  const router = useRouter()
  useRefreshOnReturn()
  const [loading, startLoading] = useTransition()

  if (totals.sales === 0) {
    return (
      <Empty className="border border-dashed">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <RiWallet3Line aria-hidden />
          </EmptyMedia>
          <EmptyTitle>No sales yet</EmptyTitle>
          <EmptyDescription>
            When one of your leads is sold, your commission and its payments show up here.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  /** The page links of one table. The other one keeps its page. */
  function links(table: keyof View, shown: number, total: number) {
    const offset = (view[table] - 1) * PAYMENTS_PAGE_SIZE
    const href = (page: number) => `/payments${paymentsSearch({ ...view, [table]: page })}`
    return (
      <PageLinks
        page={view[table]}
        pages={paymentsPageCount(total)}
        range={{ from: offset + 1, to: offset + shown }}
        total={total}
        href={href}
        onNavigate={(page) => startLoading(() => router.push(href(page), { scroll: false }))}
      />
    )
  }

  return (
    <div
      aria-busy={loading}
      className={cn("flex flex-col gap-8 transition-opacity", loading && "opacity-50")}
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <MoneyCard
          title="Total earned"
          amount={totals.earned}
          className="col-span-2 sm:col-span-1"
        />
        <MoneyCard title="Total paid" amount={totals.paid} />
        <MoneyCard title="Total owed" amount={totals.owed} />
      </div>
      <section aria-labelledby="payments-sales" className="flex flex-col gap-3">
        <h2 id="payments-sales" className="text-lg font-medium">
          Your sales
        </h2>
        <CommissionsTable commissions={commissions} />
        {links("sales", commissions.length, totals.sales)}
      </section>
      <section aria-labelledby="payments-history" className="flex flex-col gap-3">
        <h2 id="payments-history" className="text-lg font-medium">
          Payment history
        </h2>
        {paymentCount === 0 ? (
          <p className="text-sm text-muted-foreground">No payments yet.</p>
        ) : (
          <>
            <PaymentHistory payments={payments} />
            {links("history", payments.length, paymentCount)}
          </>
        )}
      </section>
    </div>
  )
}
