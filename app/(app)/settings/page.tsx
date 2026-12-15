import type { Metadata } from "next"
import { io } from "next/cache"
import { Suspense } from "react"

import { PageHeader } from "@/components/page-header"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { FieldGroup, FieldSeparator } from "@/components/ui/field"
import { Skeleton } from "@/components/ui/skeleton"
import { EmailForm } from "@/features/settings/components/email-form"
import { LogoutButton } from "@/features/settings/components/logout-button"
import { PasswordForm } from "@/features/settings/components/password-form"
import {
  MorningEmailSwitch,
  ReportLanguagePicker,
  TimezonePicker,
} from "@/features/settings/components/preference-controls"
import { ThemePicker } from "@/features/settings/components/theme-picker"
import { UsernameForm } from "@/features/settings/components/username-form"
import { getSettings } from "@/features/settings/queries"
import { timezoneOptions } from "@/lib/timezones"

export const metadata: Metadata = { title: "Settings" }

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Profile, password and preferences." />
      <div className="flex max-w-3xl flex-col gap-6">
        <Suspense fallback={<CardSkeleton rows={2} />}>
          <ProfileCard />
        </Suspense>
        <Card>
          <CardHeader>
            <CardTitle>Password</CardTitle>
            <CardDescription>
              Changing it signs you out on your other devices.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PasswordForm />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Preferences</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Suspense fallback={<PreferencesSkeleton />}>
                <SavedPreferences />
              </Suspense>
              <FieldSeparator />
              <ThemePicker />
            </FieldGroup>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Log out</CardTitle>
            <CardDescription>Sign out on this device.</CardDescription>
          </CardHeader>
          <CardContent>
            <LogoutButton />
          </CardContent>
        </Card>
      </div>
    </>
  )
}

async function ProfileCard() {
  const settings = await getSettings()
  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile</CardTitle>
        <CardDescription>
          Teammates find you by your username when sending leads.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup>
          <UsernameForm username={settings.username} />
          <FieldSeparator />
          <EmailForm email={settings.email} pendingEmail={settings.pendingEmail} />
        </FieldGroup>
      </CardContent>
    </Card>
  )
}

async function SavedPreferences() {
  const settings = await getSettings()
  await io()
  // Offsets shown in the picker are for today (daylight saving).
  const options = timezoneOptions(new Date())
  return (
    <>
      <TimezonePicker initial={settings.timezone} options={options} />
      <FieldSeparator />
      <ReportLanguagePicker initial={settings.reportLanguage} />
      <FieldSeparator />
      <MorningEmailSwitch
        initial={settings.morningEmailEnabled}
        isAdmin={settings.isAdmin}
      />
    </>
  )
}

function CardSkeleton({ rows }: { rows: number }) {
  return (
    <div className="flex flex-col gap-4 rounded-4xl border p-6">
      <Skeleton className="h-6 w-32" />
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  )
}

function PreferencesSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-16 w-full max-w-sm" />
      <Skeleton className="h-12 w-56" />
      <Skeleton className="h-10 w-full" />
    </div>
  )
}
