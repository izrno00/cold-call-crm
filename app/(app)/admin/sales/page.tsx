import { RiMoneyEuroCircleLine } from "@remixicon/react"
import type { Metadata } from "next"

import { ComingSoon } from "@/components/coming-soon"
import { PageHeader } from "@/components/page-header"

export const metadata: Metadata = { title: "Sales" }

export default function AdminSalesPage() {
  return (
    <>
      <PageHeader title="Sales" description="Sales, commission and payments." />
      <ComingSoon milestone="M5" icon={RiMoneyEuroCircleLine} />
    </>
  )
}
