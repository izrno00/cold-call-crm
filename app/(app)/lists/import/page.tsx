import { RiArrowLeftLine } from "@remixicon/react"
import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"

import { PageHeader } from "@/components/page-header"
import { Skeleton } from "@/components/ui/skeleton"
import { ImportWizard } from "@/features/import/components/import-wizard"
import { listLists } from "@/features/lists/queries"
import { getCurrentUser } from "@/lib/auth"

export const metadata: Metadata = { title: "Import list" }

export default function ImportPage(props: PageProps<"/lists/import">) {
  return (
    <>
      <Link
        href="/lists"
        className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <RiArrowLeftLine aria-hidden className="size-4" />
        All lists
      </Link>
      <PageHeader
        title="Import list"
        description="Upload an Outscraper Google Maps export or the CallScan template. You can check every row before importing."
      />
      <Suspense fallback={<ImportSkeleton />}>
        <ImportContent {...props} />
      </Suspense>
    </>
  )
}

async function ImportContent({ searchParams }: PageProps<"/lists/import">) {
  const user = await getCurrentUser()
  const { list } = await searchParams
  const requested = Array.isArray(list) ? list[0] : list
  // Nothing can be added to a list that is being sent.
  const lists = (await listLists(user.id)).filter((l) => l.sending === null)
  const initialListId = lists.some((l) => l.id === requested) ? requested : undefined

  return (
    <ImportWizard
      lists={lists.map(({ id, name, leadCount }) => ({ id, name, leadCount }))}
      initialListId={initialListId}
      username={user.username}
    />
  )
}

function ImportSkeleton() {
  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <Skeleton className="h-36 w-full rounded-3xl" />
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-9 w-full" />
    </div>
  )
}
