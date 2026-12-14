"use client"

import { useMemo } from "react"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ALL_TIME, monthLabel, type MonthFilter } from "@/lib/months"

/** Picks a month (`2026-12`) and, with `allTime`, "All time". */
export function MonthSelect({
  value,
  months,
  allTime = false,
  label,
  onChange,
}: {
  value: MonthFilter
  /** The months that can be picked, newest first. */
  months: readonly string[]
  allTime?: boolean
  /** For screen readers. */
  label: string
  onChange: (month: MonthFilter) => void
}) {
  const items = useMemo(
    () =>
      [...(allTime ? [ALL_TIME] : []), ...months].map((month) => ({
        value: month,
        label: monthLabel(month),
      })),
    [allTime, months],
  )
  return (
    <Select items={items} value={value} onValueChange={(month) => month && onChange(month)}>
      <SelectTrigger className="w-full sm:w-52" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="start">
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
