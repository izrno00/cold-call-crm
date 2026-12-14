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

/** Shown to everyone, so it is part of the static shell. */
export const MAIN_NAV: NavItem[] = [
  { title: "Dashboard", href: "/dashboard", icon: RiDashboardLine },
  { title: "Leads", href: "/lists", icon: RiListCheck2 },
  { title: "Web Audit", href: "/audits", icon: RiGlobalLine },
]

/** Shown only to callers: the admin earns no commission. */
export const PAYMENTS_NAV: NavItem = {
  title: "Payments",
  href: "/payments",
  icon: RiWallet3Line,
}

/** Has a count of the leads that wait for the admin. */
export const QUEUE_PATH = "/admin/queue"

/** Shown only to the admin. */
export const ADMIN_NAV: NavItem[] = [
  { title: "Users", href: "/admin/users" },
  { title: "Queue", href: QUEUE_PATH },
  { title: "Sales", href: "/admin/sales" },
  { title: "Invites", href: "/admin/invites" },
  { title: "Follow-ups", href: "/admin/follow-ups" },
]

export function isActivePath(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`)
}
