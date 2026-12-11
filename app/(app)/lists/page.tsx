import type { Metadata } from "next"
import { Suspense } from "react"

import { PageHeader } from "@/components/page-header"
import { Skeleton } from "@/components/ui/skeleton"
import { DownloadTemplateButton } from "@/features/import/components/download-template-button"
import { ImportButton } from "@/features/import/components/import-button"
import { CreateListDialog } from "@/features/lists/components/create-list-dialog"
import { ListsTable } from "@/features/lists/components/lists-table"

export const metadata: Metadata = { title: "Leads" }

export default function ListsPage() {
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
        <ListsTable />
      </Suspense>
    </>
  )
}

function ListsSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-14 w-full" />
    </div>
  )
}
