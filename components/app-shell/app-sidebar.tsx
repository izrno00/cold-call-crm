import Link from "next/link"
import { Suspense } from "react"

import { Brand } from "@/components/brand"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import { getWaitingCount } from "@/features/admin/queries"
import { getCurrentUser } from "@/lib/auth"

import { NavAdmin } from "./nav-admin"
import { MAIN_NAV } from "./nav-items"
import { NavMain, NavPayments } from "./nav-main"

export function AppSidebar() {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              tooltip="CallScan"
              render={<Link href="/dashboard" aria-label="CallScan home" />}
            >
              <Brand className="[&>span:last-child]:group-data-[collapsible=icon]:hidden" />
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {/* NavMain reads the pathname, which isn't known when the shell is
            prerendered for a dynamic route like /lists/[listId]. */}
        <Suspense fallback={<NavMainSkeleton />}>
          <NavMain>
            {/* Streams in like the admin section, so the admin never sees it
                appear and disappear. */}
            <Suspense>
              <PaymentsNavGate />
            </Suspense>
          </NavMain>
        </Suspense>
        {/* Role check reads the session, so it streams in. No fallback:
            callers never see an admin section appear and disappear. */}
        <Suspense>
          <AdminNavGate />
        </Suspense>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  )
}

async function PaymentsNavGate() {
  const user = await getCurrentUser()
  if (user.role === "admin") return null
  return <NavPayments />
}

async function AdminNavGate() {
  const user = await getCurrentUser()
  if (user.role !== "admin") return null
  return <NavAdmin waiting={{ count: await getWaitingCount() }} />
}

function NavMainSkeleton() {
  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu>
          {MAIN_NAV.map((item) => (
            <SidebarMenuItem key={item.href}>
              <Skeleton className="h-8 w-full" />
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
