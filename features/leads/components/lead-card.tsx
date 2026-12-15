import { LeadWebsiteBadges } from "@/components/lead-website-badges"
import { Checkbox } from "@/components/ui/checkbox"
import { cn } from "@/lib/utils"

import type { LeadRow } from "../queries"
import { LeadCalls } from "./lead-calls"
import { FieldText, GoogleLink, isInteractiveTarget, PhoneLink } from "./lead-fields"
import { LeadListLink } from "./lead-list-link"
import { LeadOpenState } from "./lead-open-state"
import { LeadReminder } from "./lead-reminder"
import { LeadRowActions } from "./lead-row-actions"
import { LeadSending } from "./lead-sending"
import { StatusMenu } from "./status-menu"

/** One lead below `md`: the same data as a table row. */
export function LeadCard({
  lead,
  selected,
  expanded,
  details,
  onSelectedChange,
  onToggleExpanded,
  onEdit,
  onSend,
  onDelete,
}: {
  lead: LeadRow
  selected: boolean
  expanded: boolean
  /** The expanded panel, shown under the card's data. */
  details: React.ReactNode
  onSelectedChange: (selected: boolean) => void
  onToggleExpanded: () => void
  onEdit: () => void
  onSend: () => void
  onDelete: () => void
}) {
  return (
    <li
      data-lead={lead.id}
      className={cn(
        // Below the sticky header when a link scrolls here.
        "flex scroll-mt-18 items-start gap-3 rounded-3xl border p-4",
        selected && "bg-muted"
      )}
      onClick={(event) => {
        // Clicks inside a menu or dialog bubble up through portals.
        if (!event.currentTarget.contains(event.target as Node)) return
        if (isInteractiveTarget(event.target)) return
        onToggleExpanded()
      }}
    >
      <Checkbox
        className="mt-1"
        checked={selected}
        onCheckedChange={onSelectedChange}
        aria-label={`Select ${lead.company}`}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="font-medium break-words">{lead.company}</div>
            {lead.type && (
              <div className="text-xs text-muted-foreground">{lead.type}</div>
            )}
            <LeadListLink lead={lead} />
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <StatusMenu lead={lead} />
            <LeadSending lead={lead} />
            <LeadReminder lead={lead} />
          </div>
        </div>
        <div>
          <PhoneLink phone={lead.phone} />
          <LeadOpenState lead={lead} />
        </div>
        <LeadWebsiteBadges
          websiteKind={lead.website_kind}
          websiteUrl={lead.website_url}
          bookingUrl={lead.booking_url}
        />
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Owner</dt>
          <dd className="min-w-0 break-words">
            <FieldText value={lead.owner_name} />
          </dd>
          <dt className="text-muted-foreground">City</dt>
          <dd className="min-w-0 break-words">
            <FieldText value={[lead.city, lead.country].filter(Boolean).join(", ")} />
          </dd>
        </dl>
        <div className="flex items-center justify-between gap-2 text-sm">
          <LeadCalls lead={lead} />
          <div className="flex items-center gap-1">
            <GoogleLink lead={lead} />
            <LeadRowActions
              lead={lead}
              expanded={expanded}
              onToggleExpanded={onToggleExpanded}
              onEdit={onEdit}
              onSend={onSend}
              onDelete={onDelete}
            />
          </div>
        </div>
        {expanded && <div className="border-t pt-4">{details}</div>}
      </div>
    </li>
  )
}
