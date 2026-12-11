import { RiGlobalLine } from "@remixicon/react"
import type { Metadata } from "next"

import { ComingSoon } from "@/components/coming-soon"
import { PageHeader } from "@/components/page-header"

export const metadata: Metadata = { title: "Web Audit" }

export default function AuditsPage() {
  return (
    <>
      <PageHeader title="Web Audit" description="AI reviews of prospects' websites." />
      <ComingSoon milestone="M8" icon={RiGlobalLine} />
    </>
  )
}
