import { RiListCheck2 } from "@remixicon/react"

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"

import { ImportButton } from "@/features/import/components/import-button"

import type { ListSummary } from "../queries"
import { CreateListDialog } from "./create-list-dialog"
import { ListsView } from "./lists-view"

/** The user's lists, or how to start when there are none. */
export function ListsTable({ lists }: { lists: ListSummary[] }) {
  if (lists.length === 0) {
    return (
      <Empty className="border border-dashed">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <RiListCheck2 aria-hidden />
          </EmptyMedia>
          <EmptyTitle>No lists yet</EmptyTitle>
          <EmptyDescription>
            Import an Outscraper export, or create a list for leads you add by
            hand.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <div className="flex flex-wrap justify-center gap-2">
            <ImportButton />
            <CreateListDialog variant="outline" />
          </div>
        </EmptyContent>
      </Empty>
    )
  }

  return <ListsView lists={lists} />
}
