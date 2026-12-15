import { RiArrowLeftLine, RiDownload2Line } from "@remixicon/react"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { Suspense } from "react"

import { PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ImportButton } from "@/features/import/components/import-button"
import { ImportResultCard, ImportsSection } from "@/features/import/components/import-result"
import { getImportSummary, listImports } from "@/features/import/queries"
import { AddLeadButton } from "@/features/leads/components/add-lead-button"
import { SendingTo } from "@/features/leads/components/lead-sending"
import { LeadsView } from "@/features/leads/components/leads-view"
import { findLeadPage, queryLeads } from "@/features/leads/queries"
import { ListActionsMenu } from "@/features/lists/components/list-actions-menu"
import { SentBy } from "@/features/lists/components/sent-by"
import { formatDate, leadCountLabel } from "@/features/lists/format"
import { getList } from "@/features/lists/queries"
import { exportHref } from "@/features/lists/schemas"
import { CancelTransferButton } from "@/features/transfers/components/cancel-transfer-button"
import { getCurrentUser } from "@/lib/auth"
import { goToPage, leadViewSearch, pageCount, parseLeadView } from "@/lib/leads/view"
import { serverNow } from "@/lib/server-now"

export const metadata: Metadata = { title: "List" }

export default function ListPage(props: PageProps<"/lists/[listId]">) {
  return (
    <>
      <Link
        href="/lists"
        className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <RiArrowLeftLine aria-hidden className="size-4" />
        All lists
      </Link>
      <Suspense fallback={<ListSkeleton />}>
        <ListContent {...props} />
      </Suspense>
    </>
  )
}

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

async function ListContent({
  params,
  searchParams,
}: PageProps<"/lists/[listId]">) {
  const { listId } = await params
  const query = await searchParams
  const urlView = parseLeadView(query)
  const importId = first(query.import)
  // `?lead=` opens one lead (a notification, the morning email), on its own only:
  // with a search or filter the lead may not even be among the rows.
  const leadId = leadViewSearch(urlView) === "" ? first(query.lead) : undefined

  const user = await getCurrentUser()
  const list = await getList(listId, user.id)
  if (!list) notFound()

  const leadPage = leadId ? await findLeadPage({ ownerId: user.id, listId }, leadId) : null
  const view = leadPage ? { ...urlView, page: leadPage } : urlView
  const [{ rows, total }, imports, justImported] = await Promise.all([
    queryLeads({ ownerId: user.id, listId, view }),
    listImports(listId),
    importId ? getImportSummary(importId) : Promise.resolve(null),
  ])
  // A page past the end (e.g. after deleting leads) goes to the last page.
  if (rows.length === 0 && view.page > 1) {
    const last = goToPage(view, pageCount(total, view.shift), 0)
    redirect(`/lists/${list.id}${leadViewSearch(last)}`)
  }

  return (
    <>
      <PageHeader
        title={list.name}
        description={`${leadCountLabel(list.leadCount)} · Added ${formatDate(list.createdAt)}`}
      >
        <div className="flex items-center gap-2">
          <AddLeadButton listId={list.id} basePath={`/lists/${list.id}`} />
          <ImportButton
            listId={list.id}
            variant="outline"
            label="Import"
            disabled={list.sending !== null}
          />
          {/* A plain link: the route handler answers with a file download. */}
          <Button
            variant="outline"
            render={<a href={exportHref([list.id])} />}
            nativeButton={false}
          >
            <RiDownload2Line aria-hidden data-icon="inline-start" />
            Export
          </Button>
          <ListActionsMenu list={list} redirectAfterDelete="/lists" />
        </div>
      </PageHeader>
      <SentBy list={list} className="-mt-3 max-w-prose" />
      {list.sending && (
        <div className="-my-2 flex items-center gap-1">
          <SendingTo username={list.sending.to} className="text-sm" />
          <CancelTransferButton
            transferId={list.sending.transferId}
            leadCount={list.sending.leadCount}
            label="Cancel sending this list"
          />
        </div>
      )}
      {justImported && justImported.listId === list.id && (
        <ImportResultCard
          summary={justImported}
          listId={list.id}
          username={user.username}
        />
      )}
      <LeadsView
        listId={list.id}
        basePath={`/lists/${list.id}`}
        view={view}
        rows={rows}
        total={total}
        listTotal={list.leadCount}
        timezone={user.timezone}
        serverNow={await serverNow()}
        isAdmin={user.role === "admin"}
        openLead={leadId && leadPage ? { id: leadId } : null}
        emptyAction={
          <div className="flex flex-wrap justify-center gap-2">
            <ImportButton listId={list.id} />
            <AddLeadButton
              listId={list.id}
              basePath={`/lists/${list.id}`}
              variant="outline"
            />
          </div>
        }
      />
      <ImportsSection imports={imports} username={user.username} />
    </>
  )
}

function ListSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-full" />
    </div>
  )
}
