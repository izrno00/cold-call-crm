import { RiInboxLine } from "@remixicon/react"
import type { Metadata } from "next"

import { ComingSoon } from "@/components/coming-soon"
import { PageHeader } from "@/components/page-header"

export const metadata: Metadata = { title: "Queue" }

export default function AdminQueuePage() {
  return (
    <>
      <PageHeader title="Queue" description="Leads waiting for a demo or payment." />
      <ComingSoon milestone="M5" icon={RiInboxLine} />
    </>
  )
}
