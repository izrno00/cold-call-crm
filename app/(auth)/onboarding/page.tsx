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
import { OnboardingForm } from "@/features/auth/components/onboarding-form"
import { getSessionUser } from "@/lib/auth"

export const metadata: Metadata = { title: "Welcome" }

// Invite landing: /auth/confirm signs the invitee in, then lands here. Users
// without a username are sent here from every app page (lib/auth.ts).
export default function OnboardingPage() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Welcome to CallScan</CardTitle>
        <CardDescription>
          Pick a username and a password to finish setting up your account.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Suspense fallback={<OnboardingSkeleton />}>
          <OnboardingLoader />
        </Suspense>
      </CardContent>
    </Card>
  )
}

async function OnboardingLoader() {
  const user = await getSessionUser()
  if (user.username !== null) redirect("/dashboard")
  return <OnboardingForm email={user.email} />
}

function OnboardingSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-10 w-full rounded-4xl" />
    </div>
  )
}
