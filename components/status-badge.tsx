import { cva } from "class-variance-authority"

import { Badge } from "@/components/ui/badge"
import { LEAD_STATUS_LABEL, type LeadStatus } from "@/lib/status"
import { cn } from "@/lib/utils"

// Colours come from the --status-* tokens in app/globals.css (PRD §4.3).
const statusBadgeVariants = cva("border", {
  variants: {
    status: {
      new: "border-status-new/30 bg-status-new/15 text-status-new",
      no_answer:
        "border-status-no-answer/30 bg-status-no-answer/15 text-status-no-answer",
      call_later:
        "border-status-call-later/30 bg-status-call-later/15 text-status-call-later",
      demo_awaiting:
        "border-status-demo-awaiting/30 bg-status-demo-awaiting/15 text-status-demo-awaiting",
      demo_sent:
        "border-status-demo-sent/30 bg-status-demo-sent/15 text-status-demo-sent",
      pending_payment:
        "border-status-pending-payment/30 bg-status-pending-payment/15 text-status-pending-payment",
      sold: "border-status-sold/30 bg-status-sold/15 text-status-sold",
      lost: "border-status-lost/30 bg-status-lost/15 text-status-lost",
    } satisfies Record<LeadStatus, string>,
  },
})

export function StatusBadge({
  status,
  className,
}: {
  status: LeadStatus
  className?: string
}) {
  return (
    <Badge
      variant="outline"
      className={cn(statusBadgeVariants({ status }), className)}
    >
      {LEAD_STATUS_LABEL[status]}
    </Badge>
  )
}
