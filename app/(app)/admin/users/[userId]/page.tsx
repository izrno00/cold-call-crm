import type { Metadata } from "next"
import { notFound, redirect } from "next/navigation"
import { Suspense } from "react"
import { z } from "zod"

import { Skeleton } from "@/components/ui/skeleton"
import { UserDetailView } from "@/features/admin/components/user-detail-view"
import {
  getDeactivationPreview,
  getUserStats,
  listFollowUps,
  listStatsMonths,
} from "@/features/admin/queries"
import { listOpenCommissions } from "@/features/payments/queries"
import { countSales, listSales } from "@/features/sales/queries"
import { parseUserView, userSearch } from "@/lib/admin/users"
import { requireAdmin } from "@/lib/auth"
import { ALL_TIME } from "@/lib/months"
import { salesPageCount } from "@/lib/sales/view"
import { serverNow } from "@/lib/server-now"
import { todayIn } from "@/lib/time"

export const metadata: Metadata = { title: "User" }

export default function AdminUserPage(props: PageProps<"/admin/users/[userId]">) {
  return (
    <Suspense fallback={<UserSkeleton />}>
      <UserContent {...props} />
    </Suspense>
  )
}

async function UserContent({ params, searchParams }: PageProps<"/admin/users/[userId]">) {
  const admin = await requireAdmin()
  const { userId } = await params
  if (!z.uuid().safeParse(userId).success) notFound()

  const now = await serverNow()
  const today = todayIn(new Date(now), admin.timezone)
  const view = parseUserView(await searchParams, today)
  const [user, months, openCommissions, followUps, sales, saleCount, preview] = await Promise.all([
    getUserStats(view.month, userId),
    listStatsMonths(view.month, today, admin.timezone),
    listOpenCommissions(userId),
    listFollowUps(userId),
    listSales({ month: ALL_TIME, page: view.page }, userId),
    countSales(userId),
    getDeactivationPreview(userId),
  ])
  if (!user) notFound()

  // A page past the end (e.g. after cancelling a sale) goes to the last page.
  if (sales.length === 0 && view.page > 1) {
    const last = { ...view, page: salesPageCount(saleCount) }
    redirect(`/admin/users/${userId}${userSearch(last, today)}`)
  }

  return (
    <UserDetailView
      user={user}
      view={view}
      months={months}
      openCommissions={openCommissions}
      followUps={followUps}
      sales={sales}
      saleCount={saleCount}
      deactivation={preview}
      adminId={admin.id}
      timezone={admin.timezone}
      today={today}
      serverNow={now}
    />
  )
}

function UserSkeleton() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-5 w-24" />
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-5 w-60" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {[0, 1, 2, 3].map((card) => (
          <Skeleton key={card} className="h-20 w-full rounded-4xl" />
        ))}
      </div>
      <Skeleton className="h-56 w-full rounded-3xl" />
      <Skeleton className="h-56 w-full rounded-3xl" />
    </div>
  )
}
