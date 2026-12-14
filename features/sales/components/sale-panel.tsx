"use client"

import { NoData } from "@/components/no-data"
import { PanelScrim } from "@/components/panel-scrim"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { useIsMobile } from "@/hooks/use-mobile"
import { useTransientState } from "@/hooks/use-transient-open"
import { formatMoney } from "@/lib/money"
import { formatCalendarDay } from "@/lib/time"
import { cn } from "@/lib/utils"

import type { SaleRow } from "../queries"
import { CancelSaleDialog } from "./cancel-sale-dialog"
import { EditSaleDialog } from "./edit-sale-dialog"
import { PaymentsSection } from "./payments-section"
import { CommissionAmount, Seller } from "./sale-cells"

/** One sale: from the right on desktop, from the bottom on phones. */
export function SalePanel({
  sale,
  open,
  userId,
  timezone,
  onClose,
}: {
  /** It stays while the panel closes. */
  sale: SaleRow | null
  open: boolean
  userId: string
  timezone: string
  onClose: () => void
}) {
  const isMobile = useIsMobile()
  const [dialog, setDialog] = useTransientState<"edit" | "cancel" | null>(null)
  const closeDialog = (next: boolean) => !next && setDialog(null)
  const hasPayments = (sale?.commission?.paid ?? 0) > 0

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        className={cn(
          "gap-0",
          isMobile
            ? "max-h-[92dvh] rounded-t-4xl"
            : "data-[side=right]:w-full data-[side=right]:sm:max-w-md",
        )}
      >
        {sale && (
          <>
            <SheetHeader className="pr-14">
              <SheetTitle className="break-words">{sale.company}</SheetTitle>
              <SheetDescription>
                {sale.lead_id === null
                  ? "The lead was deleted after the sale"
                  : `Sold on ${formatCalendarDay(sale.sold_on)}`}
              </SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-2 pb-2">
              <dl className="flex flex-col divide-y">
                <Detail label="Sale amount">
                  <span className="font-medium">{formatMoney(sale.sale_amount)}</span>
                </Detail>
                <Detail label="Sale date">{formatCalendarDay(sale.sold_on)}</Detail>
                <Detail label="Caller">
                  <Seller sale={sale} userId={userId} />
                  {!sale.seller_active && <span className="text-muted-foreground"> (inactive)</span>}
                </Detail>
                <Detail label="Commission">
                  {sale.commission ? (
                    <CommissionAmount sale={sale} field="amount" />
                  ) : (
                    <span className="text-muted-foreground">None on your own sales</span>
                  )}
                </Detail>
              </dl>
              {sale.commission && (
                <PaymentsSection
                  key={sale.commission.id}
                  commission={sale.commission}
                  company={sale.company}
                  timezone={timezone}
                  open={open}
                />
              )}
              <div className="flex flex-col gap-1 border-t py-3">
                <h3 className="text-sm text-muted-foreground">Note (only you see this)</h3>
                <p className="text-sm break-words whitespace-pre-wrap">{sale.note ?? <NoData />}</p>
              </div>
            </div>
            <SheetFooter>
              {hasPayments && (
                <p id="cancel-sale-blocked" className="text-sm text-muted-foreground">
                  This sale has payments, so it can&apos;t be cancelled. Delete them first.
                </p>
              )}
              <div className="flex gap-2">
                <Button className="flex-1" variant="outline" onClick={() => setDialog("edit")}>
                  Edit
                </Button>
                <Button
                  className="flex-1"
                  variant="destructive"
                  disabled={hasPayments}
                  aria-describedby={hasPayments ? "cancel-sale-blocked" : undefined}
                  onClick={() => setDialog("cancel")}
                >
                  Cancel sale
                </Button>
              </div>
            </SheetFooter>
            {/* In the panel, so Escape closes only them. */}
            {open && dialog && <PanelScrim />}
            <EditSaleDialog
              sale={sale}
              timezone={timezone}
              open={open && dialog === "edit"}
              onOpenChange={closeDialog}
            />
            <CancelSaleDialog
              sale={sale}
              open={open && dialog === "cancel"}
              onOpenChange={closeDialog}
              onCancelled={() => {
                setDialog(null)
                onClose()
              }}
            />
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-3 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right break-words tabular-nums">{children}</dd>
    </div>
  )
}
