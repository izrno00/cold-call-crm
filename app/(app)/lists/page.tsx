import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Suspense } from "react"

import { PageHeader } from "@/components/page-header"
import { Skeleton } from "@/components/ui/skeleton"
import { DownloadTemplateButton } from "@/features/import/components/download-template-button"
import { ImportButton } from "@/features/import/components/import-button"
import { LeadsView } from "@/features/leads/components/leads-view"
import { queryLeads } from "@/features/leads/queries"
import { CreateListDialog } from "@/features/lists/components/create-list-dialog"
import { ListsTable } from "@/features/lists/components/lists-table"
import { listLists } from "@/features/lists/queries"
import { getCurrentUser } from "@/lib/auth"
import {
  DEFAULT_LEAD_VIEW,
  goToPage,
  leadViewSearch,
  pageCount,
  parseLeadView,
} from "@/lib/leads/view"
import { serverNow } from "@/lib/server-now"

export const metadata: Metadata = { title: "Leads" }

export default function ListsPage({ searchParams }: PageProps<"/lists">) {
  return (
    <>
      <PageHeader title="Leads" description="Your lead lists and imports.">
        <div className="flex flex-wrap items-center gap-2">
          <DownloadTemplateButton variant="ghost" />
          <CreateListDialog variant="outline" />
          <ImportButton />
        </div>
      </PageHeader>
      <Suspense fallback={<ListsSkeleton />}>
        <ListsContent searchParams={searchParams} />
      </Suspense>
    </>
  )
}

/**
 * A search box over the user's lists. With a search (`?q=`) the lists give way
 * to the matching leads of every list (PRD §7.3 "Search").
 */
async function ListsContent({
  searchParams,
}: Pick<PageProps<"/lists">, "searchParams">) {
  const parsed = parseLeadView(await searchParams)
  const user = await getCurrentUser()

  if (!parsed.q) {
    const lists = await listLists()
    if (lists.length === 0) return <ListsTable lists={lists} />
    return (
      <LeadsView
        basePath="/lists"
        view={DEFAULT_LEAD_VIEW}
        rows={[]}
        total={0}
        timezone={user.timezone}
        serverNow={await serverNow()}
        isAdmin={user.role === "admin"}
      >
        <ListsTable lists={lists} />
      </LeadsView>
    )
  }

  const { rows, total } = await queryLeads({ ownerId: user.id, view: parsed })
  // A page past the end (e.g. after deleting leads) goes to the last page.
  if (rows.length === 0 && parsed.page > 1) {
    const last = goToPage(parsed, pageCount(total, parsed.shift), 0)
    redirect(`/lists${leadViewSearch(last)}`)
  }
  return (
    <LeadsView
      basePath="/lists"
      view={parsed}
      rows={rows}
      total={total}
      timezone={user.timezone}
      serverNow={await serverNow()}
      isAdmin={user.role === "admin"}
    />
  )
}

function ListsSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="mb-2 h-9 w-full sm:w-72" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-14 w-full" />
    </div>
  )
}
