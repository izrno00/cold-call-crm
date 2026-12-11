import { Suspense } from "react"

import { Skeleton } from "@/components/ui/skeleton"
import { requireAdmin } from "@/lib/auth"

// UI gate only: RLS and the admin RPCs are the real security boundary.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<AdminSkeleton />}>
      <AdminGate>{children}</AdminGate>
    </Suspense>
  )
}

async function AdminGate({ children }: { children: React.ReactNode }) {
  await requireAdmin()
  return children
}

function AdminSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-40 w-full" />
    </div>
  )
}
