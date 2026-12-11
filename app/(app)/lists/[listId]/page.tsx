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
import { ListActionsMenu } from "@/features/lists/components/list-actions-menu"
import { LeadsTable, pageCount } from "@/features/lists/components/leads-table"
import { formatDate, leadCountLabel } from "@/features/lists/format"
import { getList, listLeadsPage } from "@/features/lists/queries"
import { exportHref } from "@/features/lists/schemas"
import { getCurrentUser } from "@/lib/auth"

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
  const { page: pageParam, import: importParam } = await searchParams
  const requested = Number(first(pageParam))
  const page = Number.isInteger(requested) && requested >= 1 ? requested : 1
  const importId = first(importParam)

  const user = await getCurrentUser()
  const list = await getList(listId)
  if (!list) notFound()

  const [{ rows, total }, imports, justImported] = await Promise.all([
    listLeadsPage(listId, page),
    listImports(listId),
    importId ? getImportSummary(importId) : Promise.resolve(null),
  ])
  // A page past the end (e.g. after deleting leads) goes to the last page.
  if (rows.length === 0 && page > 1) {
    const last = pageCount(total)
    redirect(last === 1 ? `/lists/${listId}` : `/lists/${listId}?page=${last}`)
  }

  return (
    <>
      <PageHeader
        title={list.name}
        description={`${leadCountLabel(list.leadCount)} · Added ${formatDate(list.createdAt)}`}
      >
        <div className="flex items-center gap-2">
          <ImportButton listId={list.id} variant="outline" label="Import" />
          {/* A plain link: the route handler answers with a file download. */}
          <Button
            variant="outline"
            render={<a href={exportHref([list.id])} />}
            nativeButton={false}
          >
            <RiDownload2Line aria-hidden data-icon="inline-start" />
            Export
          </Button>
          <ListActionsMenu
            id={list.id}
            name={list.name}
            redirectAfterDelete="/lists"
          />
        </div>
      </PageHeader>
      {justImported && justImported.listId === list.id && (
        <ImportResultCard
          summary={justImported}
          listId={list.id}
          username={user.username}
        />
      )}
      <LeadsTable
        listId={list.id}
        rows={rows}
        page={page}
        total={total}
        emptyAction={<ImportButton listId={list.id} />}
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
