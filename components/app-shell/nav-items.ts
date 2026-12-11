import {
  RiDashboardLine,
  RiGlobalLine,
  RiListCheck2,
  RiWallet3Line,
  type RemixiconComponentType,
} from "@remixicon/react"

export type NavItem = {
  title: string
  href: string
  icon?: RemixiconComponentType
}

export const MAIN_NAV: NavItem[] = [
  { title: "Dashboard", href: "/dashboard", icon: RiDashboardLine },
  { title: "Leads", href: "/lists", icon: RiListCheck2 },
  { title: "Web Audit", href: "/audits", icon: RiGlobalLine },
  { title: "Payments", href: "/payments", icon: RiWallet3Line },
]

/** Shown only to the admin. */
export const ADMIN_NAV: NavItem[] = [
  { title: "Users", href: "/admin/users" },
  { title: "Queue", href: "/admin/queue" },
  { title: "Sales", href: "/admin/sales" },
  { title: "Invites", href: "/admin/invites" },
  { title: "Follow-ups", href: "/admin/follow-ups" },
]

export function isActivePath(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`)
}
