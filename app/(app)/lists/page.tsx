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
import { listLists, type ListSummary } from "@/features/lists/queries"
import { TransfersSection } from "@/features/transfers/components/transfers-section"
import { listPendingTransfers } from "@/features/transfers/queries"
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

/** Lists that accepted leads can go into. One that is being sent is on its way out. */
function targetLists(lists: readonly ListSummary[]) {
  return lists.flatMap(({ id, name, leadCount, sending }) =>
    sending ? [] : [{ id, name, leadCount }]
  )
}

/**
 * The pending transfers, then a search box over the user's lists. With a search
 * (`?q=`) the lists give way to the matching leads of every list (PRD §7.3
 * "Search"). The transfers are always first, also for a user without lists:
 * that is how a new caller gets their first one.
 */
async function ListsContent({
  searchParams,
}: Pick<PageProps<"/lists">, "searchParams">) {
  const parsed = parseLeadView(await searchParams)
  const user = await getCurrentUser()

  if (!parsed.q) {
    const [lists, transfers] = await Promise.all([
      listLists(user.id),
      listPendingTransfers(user.id),
    ])
    const now = await serverNow()
    return (
      <>
        <TransfersSection transfers={transfers} lists={targetLists(lists)} serverNow={now} />
        {lists.length === 0 ? (
          <ListsTable lists={lists} />
        ) : (
          <LeadsView
            basePath="/lists"
            view={DEFAULT_LEAD_VIEW}
            rows={[]}
            total={0}
            timezone={user.timezone}
            serverNow={now}
            isAdmin={user.role === "admin"}
          >
            <ListsTable lists={lists} />
          </LeadsView>
        )}
      </>
    )
  }

  const [{ rows, total }, transfers] = await Promise.all([
    queryLeads({ ownerId: user.id, view: parsed }),
    listPendingTransfers(user.id),
  ])
  // A page past the end (e.g. after deleting leads) goes to the last page.
  if (rows.length === 0 && parsed.page > 1) {
    const last = goToPage(parsed, pageCount(total, parsed.shift), 0)
    redirect(`/lists${leadViewSearch(last)}`)
  }
  // Only selected leads can go into a list the user already has.
  const lists = transfers.incoming.some((transfer) => !transfer.wholeList)
    ? await listLists(user.id)
    : []
  const now = await serverNow()
  return (
    <>
      <TransfersSection transfers={transfers} lists={targetLists(lists)} serverNow={now} />
      <LeadsView
        basePath="/lists"
        view={parsed}
        rows={rows}
        total={total}
        timezone={user.timezone}
        serverNow={now}
        isAdmin={user.role === "admin"}
      />
    </>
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
