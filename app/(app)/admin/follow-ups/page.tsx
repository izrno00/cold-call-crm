import { RiCalendarCheckLine } from "@remixicon/react"
import type { Metadata } from "next"

import { ComingSoon } from "@/components/coming-soon"
import { PageHeader } from "@/components/page-header"

export const metadata: Metadata = { title: "Follow-ups" }

export default function AdminFollowUpsPage() {
  return (
    <>
      <PageHeader title="Follow-ups" description="Open follow-ups across the team." />
      <ComingSoon milestone="M5" icon={RiCalendarCheckLine} />
    </>
  )
}
