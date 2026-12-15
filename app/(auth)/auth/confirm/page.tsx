import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Suspense } from "react"

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { confirmEmailLink } from "@/features/auth/actions"
import { ContinueButton } from "@/features/auth/components/continue-button"
import { EMAIL_LINK_COPY, isEmailLinkType, linkInvalidPath } from "@/lib/email-link"
import { createClient } from "@/lib/supabase/server"

// The URL carries a one-time token: keep it out of search engines and out of
// the Referer header of anything the page loads or links to.
export const metadata: Metadata = {
  title: "Continue",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
}

/**
 * Landing page for Supabase email links (see supabase/templates). Opening it
 * changes nothing: mail scanners open links (and run scripts) before the
 * user does, so the token is only used when Continue is pressed. There is no
 * automatic submit on purpose.
 */
export default function ConfirmPage({ searchParams }: PageProps<"/auth/confirm">) {
  return (
    <Suspense fallback={<ConfirmSkeleton />}>
      <ConfirmCard searchParams={searchParams} />
    </Suspense>
  )
}

async function ConfirmCard({
  searchParams,
}: Pick<PageProps<"/auth/confirm">, "searchParams">) {
  const params = await searchParams
  const tokenHash = params.token_hash
  const type = params.type

  if (typeof tokenHash !== "string" || tokenHash === "" || !isEmailLinkType(type)) {
    const supabase = await createClient()
    const { data } = await supabase.auth.getClaims()
    redirect(linkInvalidPath(Boolean(data?.claims?.sub)))
  }

  const copy = EMAIL_LINK_COPY[type]

  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={confirmEmailLink} className="flex flex-col">
          <input type="hidden" name="token_hash" value={tokenHash} />
          <input type="hidden" name="type" value={type} />
          <ContinueButton />
        </form>
      </CardContent>
    </Card>
  )
}

function ConfirmSkeleton() {
  return (
    <Card>
      <CardHeader>
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-4 w-64" />
      </CardHeader>
      <CardContent>
        <Skeleton className="h-10 w-full rounded-4xl" />
      </CardContent>
    </Card>
  )
}
