import { RiWallet3Line } from "@remixicon/react"
import type { Metadata } from "next"

import { ComingSoon } from "@/components/coming-soon"
import { PageHeader } from "@/components/page-header"

export const metadata: Metadata = { title: "Payments" }

export default function PaymentsPage() {
  return (
    <>
      <PageHeader title="Payments" description="Your commission, payments and amount owed." />
      <ComingSoon milestone="M5" icon={RiWallet3Line} />
    </>
  )
}
