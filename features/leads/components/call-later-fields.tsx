"use client"

import { DatePicker } from "@/components/date-picker"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { QUICK_PICKS, quickPick, todayIn, type LocalDateTime } from "@/lib/time"

/**
 * When to call back (PRD §4.1): quick picks, a calendar and a time, all in the
 * user's timezone. A quick pick only fills the fields; the pop-up's Save sends.
 */
export function CallLaterFields({
  value,
  timezone,
  onChange,
}: {
  value: LocalDateTime
  timezone: string
  onChange: (value: LocalDateTime) => void
}) {
  const today = todayIn(new Date(), timezone)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Quick picks">
        {QUICK_PICKS.map((pick) => (
          <Button
            key={pick.id}
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onChange(quickPick(pick.id, new Date(), timezone, value.time))}
          >
            {pick.label}
          </Button>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
        <Field>
          <FieldLabel htmlFor="call-later-date">Date</FieldLabel>
          <DatePicker
            id="call-later-date"
            value={value.date}
            today={today}
            min={today}
            onChange={(date) => onChange({ ...value, date })}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="call-later-time">Time</FieldLabel>
          <Input
            id="call-later-time"
            type="time"
            value={value.time}
            onChange={(event) => onChange({ ...value, time: event.target.value })}
          />
        </Field>
      </div>
    </div>
  )
}
