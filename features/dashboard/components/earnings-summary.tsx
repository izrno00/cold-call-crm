import { RiArrowRightLine } from "@remixicon/react"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import type { DashboardScope } from "@/lib/dashboard/view"
import { formatMoney } from "@/lib/money"

import { getDashboardEarnings } from "../queries"

/**
 * The money under the cards (PRD §6.1): what a caller earned, or the admin's
 * revenue and what the team is still owed.
 */
export async function EarningsSummary({
  scope,
  isAdmin,
}: {
  scope: DashboardScope
  isAdmin: boolean
}) {
  const earnings = await getDashboardEarnings(scope)

  if (isAdmin) {
    return (
      <EarningsCard link={<EarningsLink href="/admin/sales">Sales</EarningsLink>}>
        <Figure title="Revenue this month" amount={earnings.revenue_month} />
        <Figure title="Commission owed to the team" amount={earnings.owed_total} />
      </EarningsCard>
    )
  }
  return (
    <EarningsCard link={<EarningsLink href="/payments">Payments</EarningsLink>}>
      <Figure title="Earned this month" amount={earnings.earned_month} />
      <Figure title="Paid this month" amount={earnings.paid_month} />
      <Figure title="Owed in total" amount={earnings.owed_total} />
    </EarningsCard>
  )
}

/** One row of figures with a link at the end; on phones two figures per row, like the cards above. */
function EarningsCard({ link, children }: { link?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card size="sm">
      <CardContent className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <dl className="grid w-full grid-cols-2 gap-x-4 gap-y-3 sm:flex sm:w-auto sm:flex-wrap sm:gap-x-12">{children}</dl>
        {link}
      </CardContent>
    </Card>
  )
}

function Figure({ title, amount }: { title: React.ReactNode; amount: number | null }) {
  return (
    // At the bottom, so the amounts stay level when one title takes two lines.
    <div className="flex flex-col justify-end gap-1">
      <dt className="text-muted-foreground">{title}</dt>
      <dd className="text-xl font-semibold tracking-tight tabular-nums">
        {amount === null ? <Skeleton className="h-7 w-24" /> : formatMoney(amount)}
      </dd>
    </div>
  )
}

function EarningsLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Button
      variant="ghost"
      size="sm"
      className="-mx-3 text-muted-foreground"
      render={<Link href={href} />}
      nativeButton={false}
    >
      {children}
      <RiArrowRightLine aria-hidden data-icon="inline-end" />
    </Button>
  )
}

/** Without titles: whose figures they will be isn't known yet. */
export function EarningsSummarySkeleton() {
  return (
    <EarningsCard>
      {[0, 1].map((figure) => (
        <Figure key={figure} title={<Skeleton className="h-5 w-32" />} amount={null} />
      ))}
    </EarningsCard>
  )
}
