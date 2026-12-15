"use client"

import { useMemo, useState, useTransition } from "react"
import { toast } from "sonner"

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Switch } from "@/components/ui/switch"
import type { Enums } from "@/lib/supabase/database.types"
import type { TimezoneOption } from "@/lib/timezones"

import { updatePreference } from "../actions"
import { REPORT_LANGUAGES, type PreferenceInput } from "../schemas"

/** Local value that saves on change, with a toast, and rolls back on error. */
function useSavedValue<T>(initial: T, toInput: (value: T) => PreferenceInput) {
  const [value, setValue] = useState(initial)
  const [pending, startTransition] = useTransition()

  function save(next: T) {
    const previous = value
    setValue(next)
    startTransition(async () => {
      const result = await updatePreference(toInput(next))
      if (result.ok) {
        toast.success("Saved", { id: "preference-saved" })
      } else {
        setValue(previous)
        toast.error(result.error)
      }
    })
  }

  return [value, save, pending] as const
}

export function TimezonePicker({
  initial,
  options,
}: {
  initial: string
  options: TimezoneOption[]
}) {
  const [value, save, pending] = useSavedValue(initial, (timezone: string) => ({
    timezone,
  }))
  const labels = useMemo(
    () => new Map(options.map((o) => [o.value, o.label])),
    [options]
  )
  const ids = useMemo(() => options.map((o) => o.value), [options])

  return (
    <Field>
      <FieldLabel htmlFor="settings-timezone">Timezone</FieldLabel>
      <Combobox
        items={ids}
        value={value}
        onValueChange={(next) => {
          if (next && next !== value) save(next)
        }}
        itemToStringLabel={(id) => labels.get(id) ?? id}
        disabled={pending}
      >
        <ComboboxInput
          id="settings-timezone"
          placeholder="Search timezones"
          className="w-full sm:max-w-sm"
        />
        <ComboboxContent>
          <ComboboxEmpty>No timezones found.</ComboboxEmpty>
          <ComboboxList>
            {(id: string) => (
              <ComboboxItem key={id} value={id}>
                {labels.get(id) ?? id}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      <FieldDescription>
        Used for &quot;today&quot;, callback times and the morning email.
      </FieldDescription>
    </Field>
  )
}

export function ReportLanguagePicker({
  initial,
}: {
  initial: Enums<"report_language">
}) {
  const [value, save, pending] = useSavedValue(
    initial,
    (report_language: Enums<"report_language">) => ({ report_language })
  )

  return (
    <FieldSet>
      <FieldLegend variant="label">Audit report language</FieldLegend>
      <FieldDescription>The language of new web audit reports.</FieldDescription>
      <RadioGroup
        value={value}
        onValueChange={(next) => {
          if (next !== value) save(next as Enums<"report_language">)
        }}
        disabled={pending}
        className="flex flex-wrap gap-6"
      >
        {REPORT_LANGUAGES.map((lang) => (
          <Field key={lang.value} orientation="horizontal" className="w-auto">
            <RadioGroupItem value={lang.value} id={`lang-${lang.value}`} />
            <FieldLabel htmlFor={`lang-${lang.value}`} className="font-normal">
              {lang.label}
            </FieldLabel>
          </Field>
        ))}
      </RadioGroup>
    </FieldSet>
  )
}

export function MorningEmailSwitch({
  initial,
  isAdmin,
}: {
  initial: boolean
  isAdmin: boolean
}) {
  const [checked, save, pending] = useSavedValue(
    initial,
    (morning_email_enabled: boolean) => ({ morning_email_enabled })
  )

  return (
    <Field orientation="horizontal">
      <FieldContent>
        <FieldLabel htmlFor="settings-morning-email">
          Morning summary email
        </FieldLabel>
        <FieldDescription>
          {isAdmin
            ? "At 8:00 your time, on days with callbacks, follow-ups or leads in the queue."
            : "At 8:00 your time, on days with callbacks or follow-ups."}
        </FieldDescription>
      </FieldContent>
      <Switch
        id="settings-morning-email"
        checked={checked}
        onCheckedChange={save}
        disabled={pending}
      />
    </Field>
  )
}
