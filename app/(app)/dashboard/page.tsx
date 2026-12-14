import type { Metadata } from "next"
import { Suspense } from "react"

import { PageHeader } from "@/components/page-header"
import {
  ComparisonChart,
  ComparisonChartSkeleton,
} from "@/features/dashboard/components/comparison-chart"
import {
  DashboardLists,
  DashboardListsSkeleton,
} from "@/features/dashboard/components/dashboard-lists"
import { DashboardRefresh } from "@/features/dashboard/components/dashboard-refresh"
import {
  DashboardViewProvider,
  ScopeNumbers,
} from "@/features/dashboard/components/dashboard-view"
import {
  EarningsSummary,
  EarningsSummarySkeleton,
} from "@/features/dashboard/components/earnings-summary"
import { ScopeSwitch } from "@/features/dashboard/components/scope-switch"
import { StatCards, StatCardsSkeleton } from "@/features/dashboard/components/stat-cards"
import { getDashboardDaily, getRecentActivity, getWorkLists } from "@/features/dashboard/queries"
import { getCurrentUser } from "@/lib/auth"
import { parseScope, type DashboardScope } from "@/lib/dashboard/view"
import { serverNow } from "@/lib/server-now"

export const metadata: Metadata = { title: "Dashboard" }

type SearchParams = PageProps<"/dashboard">["searchParams"]

export default function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  return (
    // Cards and a graph don't gain from a very wide screen, unlike the lead table.
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <DashboardViewProvider>
        <PageHeader title="Dashboard" description="Calls, answers and sales at a glance.">
          <Suspense>
            <AdminScopeSwitch searchParams={searchParams} />
          </Suspense>
        </PageHeader>
        <DashboardRefresh />
        <ScopeNumbers>
          <Suspense fallback={<StatCardsSkeleton />}>
            <Cards searchParams={searchParams} />
          </Suspense>
          <Suspense fallback={<EarningsSummarySkeleton />}>
            <Earnings searchParams={searchParams} />
          </Suspense>
          <Suspense fallback={<ComparisonChartSkeleton />}>
            <Comparison searchParams={searchParams} />
          </Suspense>
        </ScopeNumbers>
        <Suspense fallback={<DashboardListsSkeleton />}>
          <Lists searchParams={searchParams} />
        </Suspense>
      </DashboardViewProvider>
    </div>
  )
}

/** Whose numbers this request is for. A caller always gets their own. */
async function getScope(searchParams: SearchParams): Promise<DashboardScope> {
  const [{ scope }, user] = await Promise.all([searchParams, getCurrentUser()])
  return parseScope(scope, user.role === "admin")
}

async function AdminScopeSwitch({ searchParams }: { searchParams: SearchParams }) {
  const user = await getCurrentUser()
  if (user.role !== "admin") return null
  return <ScopeSwitch scope={await getScope(searchParams)} />
}

async function Cards({ searchParams }: { searchParams: SearchParams }) {
  return <StatCards scope={await getScope(searchParams)} />
}

async function Earnings({ searchParams }: { searchParams: SearchParams }) {
  const [scope, user] = await Promise.all([getScope(searchParams), getCurrentUser()])
  return <EarningsSummary scope={scope} isAdmin={user.role === "admin"} />
}

async function Comparison({ searchParams }: { searchParams: SearchParams }) {
  return <ComparisonChart days={await getDashboardDaily(await getScope(searchParams))} />
}

/** The work lists are the user's own in both scopes; only the activity follows the switch. */
async function Lists({ searchParams }: { searchParams: SearchParams }) {
  const user = await getCurrentUser()
  const scope = await getScope(searchParams)
  const now = await serverNow()
  const [work, activity] = await Promise.all([
    getWorkLists(user, new Date(now)),
    getRecentActivity(user.id, scope),
  ])
  return (
    <DashboardLists
      leads={[...work.leads, ...activity.leads]}
      totals={work.totals}
      calls={activity.calls}
      scope={scope}
      timezone={user.timezone}
      serverNow={now}
      isAdmin={user.role === "admin"}
    />
  )
}
