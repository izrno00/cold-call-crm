import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { PageHeader } from "@/components/page-header"
import { StatusBadge } from "@/components/status-badge"
import { WebsiteBadge } from "@/components/website-badge"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { LEAD_STATUSES, WEBSITE_KINDS } from "@/lib/status"

export const metadata: Metadata = { title: "Design tokens" }

/** Dev-only preview of the status and website badge colours. */
export default function TokensPage() {
  if (process.env.NODE_ENV === "production") notFound()

  return (
    <>
      <PageHeader
        title="Design tokens"
        description="Dev only. Check badge contrast in dark and light."
      />
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Lead statuses</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {LEAD_STATUSES.map((status) => (
              <StatusBadge key={status} status={status} />
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Website kinds</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {WEBSITE_KINDS.map((kind) => (
              <WebsiteBadge key={kind} kind={kind} />
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  )
}
