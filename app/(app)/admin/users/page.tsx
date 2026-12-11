import { RiTeamLine } from "@remixicon/react"
import type { Metadata } from "next"

import { ComingSoon } from "@/components/coming-soon"
import { PageHeader } from "@/components/page-header"

export const metadata: Metadata = { title: "Users" }

export default function AdminUsersPage() {
  return (
    <>
      <PageHeader title="Users" description="Each caller's results by month." />
      <ComingSoon milestone="M5" icon={RiTeamLine} />
    </>
  )
}
