"use client"

import { RiCalendarLine } from "@remixicon/react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  dateToDay,
  dayToDate,
  formatCalendarDay,
  QUICK_PICKS,
  quickPick,
  todayIn,
  type LocalDateTime,
} from "@/lib/time"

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
  const [calendarOpen, setCalendarOpen] = useState(false)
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
          <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
            <PopoverTrigger
              render={
                <Button
                  id="call-later-date"
                  type="button"
                  variant="outline"
                  className="justify-start font-normal"
                />
              }
            >
              <RiCalendarLine aria-hidden data-icon="inline-start" />
              {value.date ? formatCalendarDay(value.date) : "Pick a date"}
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                // The picker works on plain days, so the browser's timezone
                // doesn't matter; only "today" comes from the user's.
                today={dayToDate(today)}
                selected={dayToDate(value.date)}
                defaultMonth={dayToDate(value.date || today)}
                disabled={{ before: dayToDate(today)! }}
                weekStartsOn={1}
                onSelect={(date) => {
                  if (!date) return
                  onChange({ ...value, date: dateToDay(date) })
                  setCalendarOpen(false)
                }}
                autoFocus
              />
            </PopoverContent>
          </Popover>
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
