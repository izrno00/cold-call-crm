import { RiHammerLine, type RemixiconComponentType } from "@remixicon/react"

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"

/** Placeholder for pages that later milestones build. */
export function ComingSoon({
  milestone,
  icon: Icon = RiHammerLine,
}: {
  /** e.g. "M2" — see the build plan in docs/PRD.md §17. */
  milestone: string
  icon?: RemixiconComponentType
}) {
  return (
    <Empty className="flex-1 border border-dashed">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon aria-hidden />
        </EmptyMedia>
        <EmptyTitle>Coming soon</EmptyTitle>
        <EmptyDescription>
          This page is part of milestone {milestone}.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
