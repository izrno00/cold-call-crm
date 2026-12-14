"use client"

import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { useTransientOpen } from "@/hooks/use-transient-open"
import { lostReasonRows, type LostReasonCounts } from "@/lib/admin/users"
import { cn } from "@/lib/utils"

/** The number of Lost calls; a click shows their reasons. */
export function LostReasonsButton({
  total,
  reasons,
}: {
  total: number
  reasons: LostReasonCounts
}) {
  // Closed when the page is hidden (guides/preserving-ui-state.md).
  const [open, setOpen] = useTransientOpen()
  if (total === 0) return <span className="text-muted-foreground">0</span>
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="xs"
            className="min-w-8 tabular-nums"
            aria-label={`${total} lost. Show the reasons`}
          />
        }
      >
        {total}
      </PopoverTrigger>
      <PopoverContent className="w-60 gap-2" align="end">
        <PopoverTitle className="text-sm">Lost reasons</PopoverTitle>
        <LostReasonsList reasons={reasons} />
      </PopoverContent>
    </Popover>
  )
}

/** Each reason that came up with its number of calls, the most common first. */
export function LostReasonsList({
  reasons,
  className,
}: {
  reasons: LostReasonCounts
  className?: string
}) {
  return (
    <dl className={cn("flex flex-col gap-1.5 text-sm", className)}>
      {lostReasonRows(reasons).map(({ reason, label, count }) => (
        <div key={reason} className="flex items-baseline justify-between gap-3">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-medium tabular-nums">{count}</dd>
        </div>
      ))}
    </dl>
  )
}
