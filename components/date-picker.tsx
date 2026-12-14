"use client"

import { RiCalendarLine } from "@remixicon/react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { dateToDay, dayToDate, formatCalendarDay } from "@/lib/time"

/**
 * A button that opens a calendar, for a plain day (`2026-12-14`). The picker
 * works on days, so the browser's timezone doesn't matter; only `today` comes
 * from the user's.
 */
export function DatePicker({
  id,
  value,
  today,
  min,
  max,
  invalid,
  onChange,
}: {
  id: string
  value: string
  today: string
  /** The first and last day that can be picked. */
  min?: string
  max?: string
  invalid?: boolean
  onChange: (day: string) => void
}) {
  const [open, setOpen] = useState(false)
  const before = min ? dayToDate(min) : undefined
  const after = max ? dayToDate(max) : undefined

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            type="button"
            variant="outline"
            className="justify-start font-normal"
            aria-invalid={invalid}
          />
        }
      >
        <RiCalendarLine aria-hidden data-icon="inline-start" />
        {value ? formatCalendarDay(value) : "Pick a date"}
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          today={dayToDate(today)}
          selected={dayToDate(value)}
          defaultMonth={dayToDate(value || today)}
          disabled={[...(before ? [{ before }] : []), ...(after ? [{ after }] : [])]}
          weekStartsOn={1}
          onSelect={(date) => {
            if (!date) return
            onChange(dateToDay(date))
            setOpen(false)
          }}
          autoFocus
        />
      </PopoverContent>
    </Popover>
  )
}
