import type { Metadata } from "next"
import { Suspense } from "react"

import { PageHeader } from "@/components/page-header"
import { Skeleton } from "@/components/ui/skeleton"
import { FollowUpsView } from "@/features/admin/components/follow-ups-view"
import { listFollowUps } from "@/features/admin/queries"
import { requireAdmin } from "@/lib/auth"
import { serverNow } from "@/lib/server-now"

export const metadata: Metadata = { title: "Follow-ups" }

export default function AdminFollowUpsPage() {
  return (
    <>
      <PageHeader title="Follow-ups" description="Open follow-ups across the team." />
      <Suspense fallback={<FollowUpsSkeleton />}>
        <FollowUpsContent />
      </Suspense>
    </>
  )
}

async function FollowUpsContent() {
  const user = await requireAdmin()
  const [leads, now] = await Promise.all([listFollowUps(), serverNow()])
  return <FollowUpsView leads={leads} userId={user.id} serverNow={now} />
}

function FollowUpsSkeleton() {
  return (
    <div className="flex flex-col gap-8">
      {[0, 1].map((group) => (
        <div key={group} className="flex flex-col gap-3">
          <Skeleton className="h-6 w-60" />
          <Skeleton className="h-56 w-full rounded-3xl" />
        </div>
      ))}
    </div>
  )
}
