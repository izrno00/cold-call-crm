import { Suspense } from "react"

import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import { displayName, getCurrentUser } from "@/lib/auth"

import { NotificationBell } from "./notification-bell"
import { ThemeToggle } from "./theme-toggle"
import { UserMenu } from "./user-menu"

export function AppHeader() {
  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 md:px-4">
      <SidebarTrigger aria-label="Toggle navigation" />
      <Separator orientation="vertical" className="mx-1 h-5" />
      <div className="flex-1" />
      <ThemeToggle />
      <NotificationBell />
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
