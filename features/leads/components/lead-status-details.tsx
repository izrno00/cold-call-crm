import { NoData } from "@/components/no-data"
import { demoContactHref } from "@/lib/leads/contact-link"
import { formatDateTime, formatDay } from "@/lib/format-date"
import { statusDetailKeys } from "@/lib/leads/status-details"
import { formatMoney } from "@/lib/money"
import { DEMO_CHANNEL_LABEL, LOST_REASON_LABEL } from "@/lib/status"

import type { LeadFields } from "../queries"
import { DetailLink } from "./detail-link"

/** The status fields that apply to the lead's status (PRD §7.3). */
export function LeadStatusDetails({
  lead,
  timezone,
  earlierDemo,
}: {
  lead: LeadFields
  timezone: string
  /** Also show a demo sent before the lead went back to Demo awaiting. */
  earlierDemo?: boolean
}) {
  const keys = statusDetailKeys(lead, { earlierDemo })

  function value(key: (typeof keys)[number]) {
    switch (key) {
      case "callback_at":
        return lead.callback_at && formatDateTime(lead.callback_at, timezone)
      case "demo_contact":
        if (!lead.demo_channel || !lead.demo_contact) return lead.demo_contact
        return (
          <>
            {DEMO_CHANNEL_LABEL[lead.demo_channel]}:{" "}
            <DetailLink
              href={demoContactHref(lead.demo_channel, lead.demo_contact, lead.country)}
            >
              {lead.demo_contact}
            </DetailLink>
          </>
        )
      case "demo_link":
        return lead.demo_link && <DetailLink href={lead.demo_link} />
      case "demo_sent_at":
        return lead.demo_sent_at && formatDay(lead.demo_sent_at, timezone)
      case "demo_note":
        return lead.demo_note && <span className="whitespace-pre-wrap">{lead.demo_note}</span>
      case "follow_up_at":
        return lead.follow_up_at && formatDay(lead.follow_up_at, timezone)
      case "agreed_price":
        return lead.agreed_price !== null && formatMoney(lead.agreed_price)
      case "lost_reason":
        return lead.lost_reason && LOST_REASON_LABEL[lead.lost_reason]
    }
  }

  const LABEL = {
    callback_at: "Call back",
    demo_contact: "Demo contact",
    demo_link: "Demo link",
    demo_sent_at: "Demo sent",
    demo_note: "Note from the admin",
    follow_up_at: "Follow-up",
    agreed_price: "Agreed price",
    lost_reason: "Lost because",
  } as const

  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-medium">Status details</h3>
      {keys.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing to show for this status.</p>
      ) : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-sm">
          {keys.map((key) => (
            <div key={key} className="contents">
              <dt className="text-muted-foreground">{LABEL[key]}</dt>
              <dd className="min-w-0 break-words">{value(key) || <NoData />}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}
