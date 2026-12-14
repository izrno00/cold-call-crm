"use client"

import { RiAddLine, RiDeleteBinLine, RiEditLine } from "@remixicon/react"
import { useId, useState } from "react"

import { PanelScrim } from "@/components/panel-scrim"
import { Button } from "@/components/ui/button"
import { useTransientState } from "@/hooks/use-transient-open"
import { formatMoney } from "@/lib/money"
import { formatCalendarDay } from "@/lib/time"
import { cn } from "@/lib/utils"

import type { CommissionPayment, SaleCommission } from "../queries"
import { DeletePaymentDialog } from "./delete-payment-dialog"
import { PaymentDialog } from "./payment-dialog"

/**
 * What is paid and owed on a commission, with its payments: record, edit and
 * delete (PRD §9.5). It belongs inside a side panel, which its pop-ups dim.
 */
export function PaymentsSection({
  commission,
  company,
  timezone,
  open,
}: {
  commission: SaleCommission
  company: string
  /** The admin's: the latest payment date is today there. */
  timezone: string
  /** Whether the panel around it is open. Its pop-ups close with it. */
  open: boolean
}) {
  const headingId = useId()
  const [dialog, setDialog] = useTransientState<"record" | "edit" | "delete" | null>(null)
  // It stays while the pop-up closes, also when the payment is gone by then.
  const [picked, setPicked] = useState<CommissionPayment | null>(null)
  const closeDialog = (next: boolean) => !next && setDialog(null)
  const { amount, paid, owed, payments } = commission

  function pick(payment: CommissionPayment, action: "edit" | "delete") {
    setPicked(payment)
    setDialog(action)
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 border-t py-4">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h3 id={headingId} className="font-medium">
          Payments
        </h3>
        {owed > 0 && (
          <Button size="sm" onClick={() => setDialog("record")}>
            <RiAddLine aria-hidden data-icon="inline-start" />
            Record payment
          </Button>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-muted-foreground">Paid</dt>
          <dd className="tabular-nums">{formatMoney(paid)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Owed</dt>
          <dd className={cn("tabular-nums", owed > 0 ? "font-medium" : "text-muted-foreground")}>
            {formatMoney(owed)}
          </dd>
        </div>
      </dl>

      {payments.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {amount === 0 ? "This sale has no commission to pay." : "No payments yet."}
        </p>
      ) : (
        <ul className="flex flex-col divide-y rounded-3xl border">
          {payments.map((payment) => {
            const name = `${formatMoney(payment.amount)} on ${formatCalendarDay(payment.paid_on)}`
            return (
              <li key={payment.id} className="flex items-start gap-2 py-2.5 pr-2 pl-4 text-sm">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5 py-1.5">
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="text-muted-foreground">
                      {formatCalendarDay(payment.paid_on)}
                    </span>
                    <span className="font-medium tabular-nums">{formatMoney(payment.amount)}</span>
                  </span>
                  {payment.note && (
                    <span className="break-words whitespace-pre-wrap">{payment.note}</span>
                  )}
                </div>
                <div className="flex shrink-0">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Edit payment: ${name}`}
                    onClick={() => pick(payment, "edit")}
                  >
                    <RiEditLine aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete payment: ${name}`}
                    onClick={() => pick(payment, "delete")}
                  >
                    <RiDeleteBinLine aria-hidden />
                  </Button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {/* In the panel, so Escape closes only them. */}
      {open && dialog && <PanelScrim />}
      <PaymentDialog
        commission={commission}
        company={company}
        payment={null}
        timezone={timezone}
        open={open && dialog === "record"}
        onOpenChange={closeDialog}
      />
      {picked && (
        <>
          <PaymentDialog
            commission={commission}
            company={company}
            payment={picked}
            timezone={timezone}
            open={open && dialog === "edit"}
            onOpenChange={closeDialog}
          />
          <DeletePaymentDialog
            payment={picked}
            company={company}
            open={open && dialog === "delete"}
            onOpenChange={closeDialog}
          />
        </>
      )}
    </section>
  )
}
