import { NoData } from "@/components/no-data"
import { DetailLink } from "@/features/leads/components/detail-link"
import { PhoneLink } from "@/features/leads/components/lead-fields"
import { LeadStatusDetails } from "@/features/leads/components/lead-status-details"
import { cn } from "@/lib/utils"

import type { TeamLead } from "../queries"

/**
 * A lead of anyone in the team, read-only: contact details, status details and
 * the note. `LeadDetails` is the editable one, for the user's own leads.
 * `stacked` puts the sections in one column, for a side panel.
 */
export function LeadInfo({ lead, stacked = false }: { lead: TeamLead; stacked?: boolean }) {
  return (
    <div className={cn("grid gap-6", !stacked && "md:grid-cols-3")}>
      <section className="flex min-w-0 flex-col gap-3">
        <h3 className="text-sm font-medium">Contact details</h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-sm">
          <Detail label="Phone">
            <PhoneLink phone={lead.phone} />
          </Detail>
          <Detail label="Owner name">{lead.owner_name}</Detail>
          <Detail label="Email">
            {lead.email && <DetailLink href={`mailto:${lead.email}`}>{lead.email}</DetailLink>}
          </Detail>
          <Detail label="Facebook">
            {lead.facebook_url && <DetailLink href={lead.facebook_url} />}
          </Detail>
          <Detail label="Instagram">
            {lead.instagram_url && <DetailLink href={lead.instagram_url} />}
          </Detail>
        </dl>
      </section>
      {/* The follow-up day is a day in the lead owner's timezone (PRD §4.4). */}
      <LeadStatusDetails lead={lead} timezone={lead.owner.timezone} earlierDemo />
      <section className="flex min-w-0 flex-col gap-3">
        <h3 className="text-sm font-medium">Notes</h3>
        <p className="text-sm break-words whitespace-pre-wrap">{lead.notes || <NoData />}</p>
      </section>
    </div>
  )
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="contents">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children || <NoData />}</dd>
    </div>
  )
}
