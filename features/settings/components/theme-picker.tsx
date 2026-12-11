"use client"

import { useTheme } from "next-themes"
import { useSyncExternalStore } from "react"

import {
  Field,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Skeleton } from "@/components/ui/skeleton"

const THEMES = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
  { value: "system", label: "System" },
] as const

const subscribe = () => () => {}

/** Dark / Light / System. Stored on this device only (next-themes). */
export function ThemePicker() {
  const { theme, setTheme } = useTheme()
  // The stored theme is only known in the browser; render it after hydration.
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  )

  return (
    <FieldSet>
      <FieldLegend variant="label">Theme</FieldLegend>
      <FieldDescription>Saved on this device only.</FieldDescription>
      {mounted ? (
        <RadioGroup
          value={theme ?? "dark"}
          onValueChange={(next) => setTheme(String(next))}
          className="flex flex-wrap gap-6"
        >
          {THEMES.map((t) => (
            <Field key={t.value} orientation="horizontal" className="w-auto">
              <RadioGroupItem value={t.value} id={`theme-${t.value}`} />
              <FieldLabel htmlFor={`theme-${t.value}`} className="font-normal">
                {t.label}
              </FieldLabel>
            </Field>
          ))}
        </RadioGroup>
      ) : (
        <Skeleton className="h-5 w-56" />
      )}
    </FieldSet>
  )
}
