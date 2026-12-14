"use client"

import { Button } from "@/components/ui/button"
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

import type { SaleRow } from "../queries"
import { CommissionAmount, Seller } from "./sale-cells"

/**
 * Sales as a table, and as cards on phones. A click anywhere on a sale opens
 * it; the company is the button for the keyboard and screen readers.
 */
export function SalesTable({
  sales,
  userId,
  showSeller = true,
  onOpen,
}: {
  sales: readonly SaleRow[]
  /** The admin, whose own sales say "You". */
  userId: string
  /** Off when all of them are one person's. */
  showSeller?: boolean
  onOpen: (sale: SaleRow) => void
}) {
  return (
    <>
      {/* Desktop: table */}
      <div className="hidden rounded-3xl border md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Sale date</TableHead>
              <TableHead>Company</TableHead>
              {showSeller && <TableHead>Caller</TableHead>}
              <TableHead className="text-right">Sale amount</TableHead>
              <TableHead className="text-right">Commission</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead className="pr-4 text-right">Owed</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sales.map((sale) => (
              <TableRow key={sale.id} className="cursor-pointer" onClick={() => onOpen(sale)}>
                <TableCell className="pl-4 text-muted-foreground">
                  {formatCalendarDay(sale.sold_on)}
                </TableCell>
                <TableCell className="max-w-72 min-w-40 whitespace-normal">
                  <OpenButton sale={sale} />
                </TableCell>
                {showSeller && (
                  <TableCell>
                    <Seller sale={sale} userId={userId} />
                  </TableCell>
                )}
                <TableCell className="text-right font-medium tabular-nums">
                  {formatMoney(sale.sale_amount)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  <CommissionAmount sale={sale} field="amount" />
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  <CommissionAmount sale={sale} field="paid" />
                </TableCell>
                <TableCell className="pr-4 text-right tabular-nums">
                  <CommissionAmount sale={sale} field="owed" />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile: cards */}
      <ul className="flex flex-col gap-3 md:hidden">
        {sales.map((sale) => (
          <li
            key={sale.id}
            className="flex cursor-pointer flex-col gap-3 rounded-3xl border p-4"
            onClick={() => onOpen(sale)}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                <OpenButton sale={sale} />
                <span className="text-sm text-muted-foreground">
                  {formatCalendarDay(sale.sold_on)}
                  {showSeller && (
                    <>
                      {" · "}
                      <Seller sale={sale} userId={userId} />
                    </>
                  )}
                </span>
              </div>
              <span className="shrink-0 text-sm font-medium tabular-nums">
                {formatMoney(sale.sale_amount)}
              </span>
            </div>
            {sale.commission && (
              <dl className="grid grid-cols-3 gap-2 text-sm">
                {(
                  [
                    ["Commission", "amount"],
                    ["Paid", "paid"],
                    ["Owed", "owed"],
                  ] as const
                ).map(([label, field]) => (
                  <div key={field} className="min-w-0">
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="break-words tabular-nums">
                      <CommissionAmount sale={sale} field={field} />
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}

/** The click bubbles up to the row or card, which opens the sale. */
function OpenButton({ sale }: { sale: SaleRow }) {
  return (
    <Button
      variant="link"
      className="h-auto justify-start border-0 p-0 text-left font-medium break-words whitespace-normal text-foreground"
      aria-haspopup="dialog"
    >
      {sale.company}
    </Button>
  )
}
