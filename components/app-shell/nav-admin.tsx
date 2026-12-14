"use client"

import { RiArrowRightSLine, RiShieldUserLine } from "@remixicon/react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState } from "react"

import { Badge } from "@/components/ui/badge"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar"

import { ADMIN_NAV, isActivePath, QUEUE_PATH } from "./nav-items"
import { useWaitingCount, type WaitingCount } from "./use-waiting-count"

/** Admin section of the sidebar. Rendered only for the admin (see AppSidebar). */
export function NavAdmin({ waiting }: { waiting: WaitingCount }) {
  const pathname = usePathname()
  const waitingCount = useWaitingCount(waiting) ?? 0
  const { isMobile, setOpenMobile, state, setOpen } = useSidebar()
  const [open, setGroupOpen] = useState(true)
  const inAdmin = isActivePath(pathname, "/admin")

  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu>
          <Collapsible
            open={open}
            onOpenChange={(next) => {
              // In icon mode the sub-pages are hidden, so a click expands the
              // sidebar and keeps the group open instead of toggling it.
              if (state === "collapsed" && !isMobile) {
                setOpen(true)
                setGroupOpen(true)
                return
              }
              setGroupOpen(next)
            }}
            render={<SidebarMenuItem />}
          >
            <CollapsibleTrigger
              render={
                <SidebarMenuButton
                  tooltip="Admin"
                  isActive={inAdmin && state === "collapsed"}
                />
              }
            >
              <RiShieldUserLine aria-hidden />
              <span>Admin</span>
              <RiArrowRightSLine
                aria-hidden
                className="ml-auto transition-transform duration-200 group-data-[collapsible=icon]:hidden [[data-panel-open]>&]:rotate-90"
              />
            </CollapsibleTrigger>
            <CollapsibleContent>
              <SidebarMenuSub>
                {ADMIN_NAV.map((item) => {
                  const active = isActivePath(pathname, item.href)
                  return (
                    <SidebarMenuSubItem key={item.href}>
                      <SidebarMenuSubButton
                        isActive={active}
                        render={
                          <Link
                            href={item.href}
                            aria-current={active ? "page" : undefined}
                            onClick={() => isMobile && setOpenMobile(false)}
                          />
                        }
                      >
                        <span>{item.title}</span>
                        {item.href === QUEUE_PATH && waitingCount > 0 && (
                          <Badge className="ml-auto min-w-5 px-1.5 tabular-nums">
                            {waitingCount}
                            <span className="sr-only">
                              {waitingCount === 1 ? "lead waiting" : "leads waiting"}
                            </span>
                          </Badge>
                        )}
                      </SidebarMenuSubButton>
                    </SidebarMenuSubItem>
                  )
                })}
              </SidebarMenuSub>
            </CollapsibleContent>
          </Collapsible>
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
