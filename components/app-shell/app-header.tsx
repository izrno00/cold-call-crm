import { RiNotification3Line } from "@remixicon/react"
import { Suspense } from "react"

import { AnimatedThemeToggle } from "@/components/animated-theme-toggle"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import { getNotifications } from "@/features/notifications/queries"
import { displayName, getCurrentUser } from "@/lib/auth"
import { serverNow } from "@/lib/server-now"

import { NotificationBell } from "./notification-bell"
import { UserMenu } from "./user-menu"

export function AppHeader() {
  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 md:px-4">
      <SidebarTrigger aria-label="Toggle navigation" />
      <Separator orientation="vertical" className="mx-1 h-5" />
      <div className="flex-1" />
      <AnimatedThemeToggle />
      <Suspense fallback={<BellFallback />}>
        <NotificationBellLoader />
      </Suspense>
      <Suspense fallback={<Skeleton className="size-8 rounded-full" />}>
        <UserMenuLoader />
      </Suspense>
    </header>
  )
}

async function UserMenuLoader() {
  const user = await getCurrentUser()
  return <UserMenu user={{ name: displayName(user), role: user.role }} />
}

async function NotificationBellLoader() {
  const user = await getCurrentUser()
  const [initial, now] = await Promise.all([getNotifications(user.id), serverNow()])
  return (
    <NotificationBell
      // Another user on this computer starts with nothing of the one before.
      key={user.id}
      userId={user.id}
      timezone={user.timezone}
      serverNow={now}
      initial={initial}
    />
  )
}

function BellFallback() {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Notifications"
      disabled
      className="disabled:opacity-100"
    >
      <RiNotification3Line aria-hidden />
    </Button>
  )
}
