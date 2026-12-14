import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { formatMoney } from "@/lib/money"
import { formatCalendarDay } from "@/lib/time"
import { cn } from "@/lib/utils"

import type { CommissionRow } from "../queries"

/** A caller's sales with their commission: a table, and cards on phones. */
export function CommissionsTable({ commissions }: { commissions: readonly CommissionRow[] }) {
  return (
    <>
      {/* Desktop: table */}
      <div className="hidden rounded-3xl border md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Sale date</TableHead>
              <TableHead>Company</TableHead>
              <TableHead className="text-right">Commission</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead className="pr-4 text-right">Owed</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {commissions.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="pl-4 text-muted-foreground">
                  {formatCalendarDay(row.sold_on)}
                </TableCell>
                <TableCell className="max-w-72 min-w-40 font-medium break-words whitespace-normal">
                  {row.company}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(row.amount)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(row.paid)}</TableCell>
                <TableCell className="pr-4 text-right tabular-nums">
                  <Owed amount={row.owed} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile: cards */}
      <ul className="flex flex-col gap-3 md:hidden">
        {commissions.map((row) => (
          <li key={row.id} className="flex flex-col gap-3 rounded-3xl border p-4 text-sm">
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="font-medium break-words">{row.company}</span>
              <span className="text-muted-foreground">{formatCalendarDay(row.sold_on)}</span>
            </div>
            <dl className="grid grid-cols-3 gap-2">
              <Amount label="Commission">{formatMoney(row.amount)}</Amount>
              <Amount label="Paid">{formatMoney(row.paid)}</Amount>
              <Amount label="Owed">
                <Owed amount={row.owed} />
              </Amount>
            </dl>
          </li>
        ))}
      </ul>
    </>
  )
}

/** What is still owed stands out; a settled 0 doesn't. */
function Owed({ amount }: { amount: number }) {
  return (
    <span className={cn(amount > 0 ? "font-medium" : "text-muted-foreground")}>
      {formatMoney(amount)}
    </span>
  )
}

function Amount({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words tabular-nums">{children}</dd>
    </div>
  )
}
