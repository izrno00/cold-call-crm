import { NoData } from "@/components/no-data"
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

import type { PaymentRow } from "../queries"

/** The payments a caller got: a table, and cards on phones. */
export function PaymentHistory({ payments }: { payments: readonly PaymentRow[] }) {
  return (
    <>
      {/* Desktop: table */}
      <div className="hidden rounded-3xl border md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Paid on</TableHead>
              <TableHead>Sale</TableHead>
              <TableHead>Note</TableHead>
              <TableHead className="pr-4 text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {payments.map((payment) => (
              <TableRow key={payment.id}>
                <TableCell className="pl-4 text-muted-foreground">
                  {formatCalendarDay(payment.paid_on)}
                </TableCell>
                <TableCell className="max-w-72 min-w-40 font-medium break-words whitespace-normal">
                  {payment.company}
                </TableCell>
                <TableCell className="max-w-96 min-w-40 break-words whitespace-pre-wrap">
                  {payment.note ?? <NoData />}
                </TableCell>
                <TableCell className="pr-4 text-right font-medium tabular-nums">
                  {formatMoney(payment.amount)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile: cards */}
      <ul className="flex flex-col gap-3 md:hidden">
        {payments.map((payment) => (
          <li key={payment.id} className="flex flex-col gap-2 rounded-3xl border p-4 text-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="font-medium break-words">{payment.company}</span>
                <span className="text-muted-foreground">{formatCalendarDay(payment.paid_on)}</span>
              </div>
              <span className="shrink-0 font-medium tabular-nums">
                {formatMoney(payment.amount)}
              </span>
            </div>
            {payment.note && <p className="break-words whitespace-pre-wrap">{payment.note}</p>}
          </li>
        ))}
      </ul>
    </>
  )
}
