"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"

import { isActivePath, MAIN_NAV, PAYMENTS_NAV, type NavItem } from "./nav-items"

/** The pages everyone has. `children` are the items that depend on the role. */
export function NavMain({ children }: { children?: React.ReactNode }) {
  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu>
          {MAIN_NAV.map((item) => (
            <NavMainItem key={item.href} item={item} />
          ))}
          {children}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}

/** Rendered only for callers (see AppSidebar). */
export function NavPayments() {
  return <NavMainItem item={PAYMENTS_NAV} />
}

function NavMainItem({ item }: { item: NavItem }) {
  const pathname = usePathname()
  const { isMobile, setOpenMobile } = useSidebar()
  const Icon = item.icon
  const active = isActivePath(pathname, item.href)

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        tooltip={item.title}
        isActive={active}
        render={
          <Link
            href={item.href}
            aria-current={active ? "page" : undefined}
            onClick={() => isMobile && setOpenMobile(false)}
          />
        }
      >
        {Icon && <Icon aria-hidden />}
        <span>{item.title}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}
