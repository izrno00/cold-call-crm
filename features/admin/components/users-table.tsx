"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"

import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { isInteractiveTarget } from "@/features/leads/components/lead-fields"
import { formatMoney } from "@/lib/money"
import { cn } from "@/lib/utils"

import type { UserStats } from "../queries"
import { LostReasonsButton } from "./lost-reasons"

/**
 * Users as a table, and as cards on phones. A click anywhere on a row opens the
 * user; the username is the link for the keyboard and screen readers.
 */
export function UsersTable({
  users,
  adminId,
  href,
}: {
  users: readonly UserStats[]
  /** The admin who is looking, marked "You". */
  adminId: string
  href: (userId: string) => string
}) {
  const router = useRouter()
  const openOnClick = (user: UserStats) => (event: React.MouseEvent<HTMLElement>) => {
    // A click in the Lost pop-up also arrives here, though it is outside the row.
    if (!event.currentTarget.contains(event.target as Node)) return
    if (!isInteractiveTarget(event.target)) router.push(href(user.user_id))
  }
  const name = (user: UserStats) => (
    <UserName user={user} isYou={user.user_id === adminId} href={href(user.user_id)} />
  )

  return (
    <>
      {/* Desktop: table */}
      <div className="hidden rounded-3xl border md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">User</TableHead>
              <NumberHead>Dials</NumberHead>
              <NumberHead>Positive answers</NumberHead>
              <NumberHead>Sales</NumberHead>
              <NumberHead>Commission</NumberHead>
              <NumberHead note="All time">Paid</NumberHead>
              <NumberHead note="All time">Owed</NumberHead>
              <NumberHead note="Due or overdue">Follow-ups</NumberHead>
              <NumberHead className="pr-4">Lost</NumberHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((user) => (
              <TableRow
                key={user.user_id}
                className={cn("cursor-pointer", !user.is_active && "text-muted-foreground")}
                onClick={openOnClick(user)}
              >
                <TableCell className="pl-4">{name(user)}</TableCell>
                <NumberCell>{user.dials}</NumberCell>
                <NumberCell>{user.positives}</NumberCell>
                <NumberCell>{user.sales}</NumberCell>
                <NumberCell>
                  <Commission user={user} field="earned" />
                </NumberCell>
                <NumberCell>
                  <Commission user={user} field="paid" />
                </NumberCell>
                <NumberCell>
                  <Commission user={user} field="owed" />
                </NumberCell>
                <NumberCell>{user.follow_ups_due}</NumberCell>
                <NumberCell className="pr-4">
                  <LostReasonsButton total={user.lost} reasons={user.lost_reasons} />
                </NumberCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile: cards */}
      <ul className="flex flex-col gap-3 md:hidden">
        {users.map((user) => (
          <li
            key={user.user_id}
            className={cn(
              "flex cursor-pointer flex-col gap-3 rounded-3xl border p-4 text-sm",
              !user.is_active && "text-muted-foreground",
            )}
            onClick={openOnClick(user)}
          >
            {name(user)}
            <dl className="grid grid-cols-3 gap-x-2 gap-y-3">
              <Figure label="Dials">{user.dials}</Figure>
              <Figure label="Positive">{user.positives}</Figure>
              <Figure label="Sales">{user.sales}</Figure>
              <Figure label="Commission">
                <Commission user={user} field="earned" />
              </Figure>
              <Figure label="Paid, all time">
                <Commission user={user} field="paid" />
              </Figure>
              <Figure label="Owed, all time">
                <Commission user={user} field="owed" />
              </Figure>
              <Figure label="Follow-ups due">{user.follow_ups_due}</Figure>
              <Figure label="Lost">
                <LostReasonsButton total={user.lost} reasons={user.lost_reasons} />
              </Figure>
            </dl>
          </li>
        ))}
      </ul>
    </>
  )
}

function UserName({ user, isYou, href }: { user: UserStats; isYou: boolean; href: string }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      <Link
        href={href}
        className={cn(
          "rounded-sm font-medium break-all underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50",
          user.is_active && "text-foreground",
        )}
      >
        {user.username}
      </Link>
      {isYou && <span className="text-muted-foreground">You</span>}
      {!user.is_active && <Badge variant="outline">Inactive</Badge>}
    </div>
  )
}

/** The admin earns no commission. */
function Commission({ user, field }: { user: UserStats; field: "earned" | "paid" | "owed" }) {
  if (user.role === "admin") {
    return (
      <span className="text-muted-foreground">
        <span aria-hidden>–</span>
        <span className="sr-only">No commission</span>
      </span>
    )
  }
  // What is still owed stands out, also for an inactive user.
  return (
    <span className={cn(field === "owed" && user.owed > 0 && "font-medium text-foreground")}>
      {formatMoney(user[field])}
    </span>
  )
}

function NumberHead({
  note,
  className,
  children,
}: {
  /** What the number covers, when it isn't the month. */
  note?: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <TableHead className={cn("text-right", className)}>
      {children}
      {note && <span className="block text-xs font-normal text-muted-foreground">{note}</span>}
    </TableHead>
  )
}

function NumberCell({ className, ...props }: React.ComponentProps<typeof TableCell>) {
  return <TableCell className={cn("text-right tabular-nums", className)} {...props} />
}

function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words tabular-nums">{children}</dd>
    </div>
  )
}
