"use client"

import { useRouter } from "next/navigation"
import { useOptimistic, useTransition } from "react"

import { MonthSelect } from "@/components/month-select"
import { useRefreshOnReturn } from "@/hooks/use-refresh-on-return"
import { userSearch } from "@/lib/admin/users"
import { cn } from "@/lib/utils"

import type { UserStats } from "../queries"
import { UsersTable } from "./users-table"

/** Everyone's results of one month, side by side (PRD §9.1). */
export function UsersView({
  month,
  months,
  users,
  adminId,
  today,
}: {
  month: string
  /** The months that can be picked, newest first. */
  months: readonly string[]
  /** Never empty: the admin is one of them. */
  users: readonly UserStats[]
  adminId: string
  /** Today for the admin: its month is the default one. */
  today: string
}) {
  const router = useRouter()
  useRefreshOnReturn()
  const [loading, startLoading] = useTransition()
  // The Select shows a pick at once, before the numbers arrive.
  const [picked, setPicked] = useOptimistic(month)

  return (
    <div className="flex flex-col gap-4">
      <MonthSelect
        label="Month"
        value={picked}
        months={months}
        onChange={(next) =>
          startLoading(() => {
            setPicked(next)
            router.push(`/admin/users${userSearch({ month: next }, today)}`, { scroll: false })
          })
        }
      />
      <div aria-busy={loading} className={cn("transition-opacity", loading && "opacity-50")}>
        <UsersTable
          users={users}
          adminId={adminId}
          href={(userId) => `/admin/users/${userId}${userSearch({ month }, today)}`}
        />
      </div>
    </div>
  )
}
