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
import { ResetPasswordForm } from "@/features/auth/components/reset-password-form"
import { getSessionUser } from "@/lib/auth"

export const metadata: Metadata = { title: "Choose a new password" }

// Reached from a reset email: /auth/confirm signs the user in, then lands here.
export default function ResetPasswordPage() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Choose a new password</CardTitle>
        <Suspense fallback={<Skeleton className="h-5 w-48" />}>
          <SignedInAs />
        </Suspense>
      </CardHeader>
      <CardContent>
        <ResetPasswordForm />
      </CardContent>
    </Card>
  )
}

async function SignedInAs() {
  const user = await getSessionUser()
  // An invitee who never finished onboarding (e.g. the admin re-sent their
  // invite as a reset link) sets the password there, with a username.
  if (user.username === null) redirect("/onboarding")
  return (
    <CardDescription>
      For {user.email}. You&apos;ll be signed out on other devices.
    </CardDescription>
  )
}
