import { RiDashboardLine } from "@remixicon/react"
import type { Metadata } from "next"

import { ComingSoon } from "@/components/coming-soon"
import { PageHeader } from "@/components/page-header"

export const metadata: Metadata = { title: "Dashboard" }

export default function DashboardPage() {
  return (
    <>
      <PageHeader title="Dashboard" description="Your calls, answers and sales at a glance." />
      <ComingSoon milestone="M4" icon={RiDashboardLine} />
    </>
  )
}
