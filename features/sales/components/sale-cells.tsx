import { NoData } from "@/components/no-data"
import { formatMoney } from "@/lib/money"
import { cn } from "@/lib/utils"

import type { SaleRow } from "../queries"

/** Who sold it: "You" for the admin's own leads. */
export function Seller({ sale, userId }: { sale: SaleRow; userId: string }) {
  if (sale.seller_id === userId) return <span className="text-muted-foreground">You</span>
  return sale.seller_username ? <>{sale.seller_username}</> : <NoData />
}

/** One of the commission's amounts. The admin's own sales have none. */
export function CommissionAmount({
  sale,
  field,
}: {
  sale: SaleRow
  field: "amount" | "paid" | "owed"
}) {
  if (!sale.commission) {
    return (
      <span className="text-muted-foreground">
        <span aria-hidden>–</span>
        <span className="sr-only">No commission</span>
      </span>
    )
  }
  const amount = sale.commission[field]
  // What is still owed stands out; a settled 0 doesn't.
  return (
    <span className={cn(field === "owed" && (amount > 0 ? "font-medium" : "text-muted-foreground"))}>
      {formatMoney(amount)}
    </span>
  )
}
