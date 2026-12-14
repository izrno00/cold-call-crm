import type { Metadata } from "next"
import { Suspense } from "react"

import { PageHeader } from "@/components/page-header"
import { Skeleton } from "@/components/ui/skeleton"
import { UsersView } from "@/features/admin/components/users-view"
import { listStatsMonths, listUserStats } from "@/features/admin/queries"
import { parseUserView } from "@/lib/admin/users"
import { requireAdmin } from "@/lib/auth"
import { serverNow } from "@/lib/server-now"
import { todayIn } from "@/lib/time"

export const metadata: Metadata = { title: "Users" }

export default function AdminUsersPage({ searchParams }: PageProps<"/admin/users">) {
  return (
    <>
      <PageHeader title="Users" description="Each user's results by month." />
      <Suspense fallback={<UsersSkeleton />}>
        <UsersContent searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function UsersContent({ searchParams }: Pick<PageProps<"/admin/users">, "searchParams">) {
  const admin = await requireAdmin()
  const today = todayIn(new Date(await serverNow()), admin.timezone)
  const { month } = parseUserView(await searchParams, today)
  const [users, months] = await Promise.all([
    listUserStats(month),
    listStatsMonths(month, today, admin.timezone),
  ])
  return (
    <UsersView month={month} months={months} users={users} adminId={admin.id} today={today} />
  )
}

function UsersSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-9 w-full sm:w-52" />
      <Skeleton className="h-56 w-full rounded-3xl" />
    </div>
  )
}
