"use client"

import { RiArrowLeftLine } from "@remixicon/react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useId, useOptimistic, useTransition } from "react"

import { FigureCard } from "@/components/figure-card"
import { MoneyCard } from "@/components/money-card"
import { MonthSelect } from "@/components/month-select"
import { PageHeader } from "@/components/page-header"
import { PageLinks } from "@/components/page-links"
import { Badge } from "@/components/ui/badge"
import type { CommissionRow } from "@/features/payments/queries"
import { PayAllOwed } from "@/features/sales/components/pay-all-owed"
import { SalesList } from "@/features/sales/components/sales-list"
import type { SaleRow } from "@/features/sales/queries"
import { useRefreshOnReturn } from "@/hooks/use-refresh-on-return"
import { userSearch, type DeactivationPreview, type UserView } from "@/lib/admin/users"
import { formatDay } from "@/lib/format-date"
import { SALES_PAGE_SIZE, salesPageCount } from "@/lib/sales/view"
import { cn } from "@/lib/utils"

import type { TeamLead, UserStats } from "../queries"
import { AccountActions } from "./account-actions"
import { AuditSettings } from "./audit-settings"
import { FollowUpsList } from "./follow-ups-list"
import { LostReasonsList } from "./lost-reasons"

/**
 * One user for the admin (PRD §9.1): a month's results, the commission paid and
 * owed, the audit settings, the open follow-ups and every sale. Only the results
 * follow the month.
 */
export function UserDetailView({
  user,
  view,
  months,
  openCommissions,
  followUps,
  sales,
  saleCount,
  deactivation,
  adminId,
  timezone,
  today,
  serverNow,
}: {
  user: UserStats
  view: UserView
  /** The months that can be picked, newest first. */
  months: readonly string[]
  /** The ones something is still owed on. */
  openCommissions: readonly CommissionRow[]
  followUps: readonly TeamLead[]
  /** One page of them. */
  sales: readonly SaleRow[]
  /** On all pages. */
  saleCount: number
  /** What deactivating the user affects. Null for the admin, who can't be deactivated. */
  deactivation: DeactivationPreview | null
  adminId: string
  /** The admin's. */
  timezone: string
  /** Today in `timezone`: its month is the default one. */
  today: string
  /** The time of the request (`lib/server-now.ts`). */
  serverNow: number
}) {
  const router = useRouter()
  useRefreshOnReturn()
  const [monthLoading, startMonth] = useTransition()
  const [salesLoading, startSales] = useTransition()
  // The Select shows a pick at once, before the numbers arrive.
  const [month, setMonth] = useOptimistic(view.month)

  const isYou = user.user_id === adminId
  // The admin earns no commission.
  const earns = user.role !== "admin"
  const href = (next: UserView) => `/admin/users/${user.user_id}${userSearch(next, today)}`
  const offset = (view.page - 1) * SALES_PAGE_SIZE

  return (
    <>
      <Link
        href={`/admin/users${userSearch({ month: view.month }, today)}`}
        className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <RiArrowLeftLine aria-hidden className="size-4" />
        All users
      </Link>
      <PageHeader title={user.username} description={isYou ? `${user.email} · You` : user.email}>
        <div className="flex flex-wrap items-center gap-3">
          {user.is_active ? (
            <Badge variant="secondary">Active</Badge>
          ) : (
            <Badge variant="outline">
              Inactive
              {user.deactivated_at && ` since ${formatDay(user.deactivated_at, timezone)}`}
            </Badge>
          )}
          {deactivation && <AccountActions user={user} preview={deactivation} />}
        </div>
      </PageHeader>

      <div className="flex flex-col gap-8">
        <Section
          title="Results"
          action={
            <MonthSelect
              label="Month of the results"
              value={month}
              months={months}
              onChange={(next) =>
                startMonth(() => {
                  setMonth(next)
                  router.push(href({ ...view, month: next }), { scroll: false })
                })
              }
            />
          }
        >
          <div
            aria-busy={monthLoading}
            className={cn(
              "flex flex-col gap-3 transition-opacity sm:gap-4",
              monthLoading && "opacity-50",
            )}
          >
            <div
              className={cn(
                "grid grid-cols-2 gap-3 sm:gap-4",
                earns ? "xl:grid-cols-4" : "sm:grid-cols-3",
              )}
            >
              <FigureCard title="Dials">{user.dials}</FigureCard>
              <FigureCard title="Positive answers">{user.positives}</FigureCard>
              <FigureCard title="Sales">{user.sales}</FigureCard>
              {earns && <MoneyCard title="Commission earned" amount={user.earned} />}
            </div>
            <div className="flex flex-col gap-2 rounded-3xl border p-4 text-sm">
              <h3 className="font-medium">
                Lost <span className="text-muted-foreground tabular-nums">{user.lost}</span>
              </h3>
              {user.lost === 0 ? (
                <p className="text-muted-foreground">No Lost calls in this month.</p>
              ) : (
                <LostReasonsList
                  reasons={user.lost_reasons}
                  className="sm:grid sm:grid-cols-2 sm:gap-x-10 xl:grid-cols-3"
                />
              )}
            </div>
          </div>
        </Section>

        {earns && (
          <Section
            title="Commission, all time"
            action={
              <PayAllOwed
                userId={user.user_id}
                username={user.username}
                commissions={openCommissions}
                timezone={timezone}
              />
            }
          >
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              <MoneyCard title="Paid" amount={user.paid} />
              <MoneyCard title="Owed" amount={user.owed} />
            </div>
          </Section>
        )}

        <Section title="Audit settings">
          <AuditSettings user={user} />
        </Section>

        {followUps.length > 0 ? (
          <FollowUpsList
            leads={followUps}
            userId={adminId}
            serverNow={serverNow}
            title="Follow-ups"
          />
        ) : (
          <Section title="Follow-ups">
            <p className="text-sm text-muted-foreground">No open follow-ups.</p>
          </Section>
        )}

        <Section title="All sales">
          <div
            aria-busy={salesLoading}
            className={cn("flex flex-col gap-4 transition-opacity", salesLoading && "opacity-50")}
          >
            <SalesList
              sales={sales}
              userId={adminId}
              timezone={timezone}
              showSeller={false}
              empty={<p className="text-sm text-muted-foreground">No sales yet.</p>}
            >
              <PageLinks
                page={view.page}
                pages={salesPageCount(saleCount)}
                range={{ from: offset + 1, to: offset + sales.length }}
                total={saleCount}
                href={(page) => href({ ...view, page })}
                onNavigate={(page) =>
                  startSales(() => router.push(href({ ...view, page }), { scroll: false }))
                }
              />
            </SalesList>
          </div>
        </Section>
      </div>
    </>
  )
}

function Section({
  title,
  action,
  children,
}: {
  title: string
  /** On the right of the title. */
  action?: React.ReactNode
  children: React.ReactNode
}) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={headingId} className="font-heading text-base font-medium">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  )
}
