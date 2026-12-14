import type { Metadata } from "next"
import { Suspense } from "react"

import { PageHeader } from "@/components/page-header"
import { Skeleton } from "@/components/ui/skeleton"
import { QueueView } from "@/features/admin/components/queue-view"
import { getQueueCounts, listQueue } from "@/features/admin/queries"
import { parseQueueTab } from "@/lib/admin/queue"
import { requireAdmin } from "@/lib/auth"
import { serverNow } from "@/lib/server-now"

export const metadata: Metadata = { title: "Queue" }

export default function AdminQueuePage({ searchParams }: PageProps<"/admin/queue">) {
  return (
    <>
      <PageHeader title="Queue" description="The team's leads that wait for you, oldest first." />
      <Suspense fallback={<QueueSkeleton />}>
        <QueueContent searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function QueueContent({ searchParams }: Pick<PageProps<"/admin/queue">, "searchParams">) {
  const user = await requireAdmin()
  const tab = parseQueueTab((await searchParams).tab)
  const [leads, counts, now] = await Promise.all([listQueue(tab), getQueueCounts(), serverNow()])
  return (
    <QueueView
      tab={tab}
      leads={leads}
      counts={counts}
      userId={user.id}
      timezone={user.timezone}
      serverNow={now}
    />
  )
}

function QueueSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-9 w-full rounded-full sm:w-96" />
      {[0, 1, 2].map((card) => (
        <Skeleton key={card} className="h-80 w-full rounded-4xl md:h-64" />
      ))}
    </div>
  )
}
