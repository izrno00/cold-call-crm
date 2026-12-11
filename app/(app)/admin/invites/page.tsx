import type { Metadata } from "next"
import { Suspense } from "react"

import { PageHeader } from "@/components/page-header"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { InviteForm } from "@/features/invites/components/invite-form"
import { InvitesList } from "@/features/invites/components/invites-list"

export const metadata: Metadata = { title: "Invites" }

// The admin layout already checks the role; RLS on invites checks it again.
export default function AdminInvitesPage() {
  return (
    <>
      <PageHeader title="Invites" description="Invite new users by email." />
      <Card>
        <CardHeader>
          <CardTitle>Send an invite</CardTitle>
          <CardDescription>
            They get an email link to pick a username and password. The link
            works for 24 hours. New users join as callers.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <InviteForm />
        </CardContent>
      </Card>
      <section className="flex flex-col gap-3" aria-labelledby="invites-heading">
        <h2 id="invites-heading" className="text-lg font-semibold">
          All invites
        </h2>
        <Suspense fallback={<InvitesSkeleton />}>
          <InvitesList />
        </Suspense>
      </section>
    </>
  )
}

function InvitesSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-full" />
    </div>
  )
}
