"use client"

import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { formatMoney } from "@/lib/money"
import { parsePrice } from "@/lib/leads/status-pick"
import { DEMO_CHANNEL_LABEL, DEMO_CHANNELS, type DemoChannel } from "@/lib/status"

const CONTACT_LABEL: Record<DemoChannel, string> = {
  email: "Email address",
  whatsapp: "WhatsApp number",
  facebook: "Facebook link or name",
  instagram: "Instagram link or handle",
}

const CONTACT_INPUT: Record<DemoChannel, "email" | "tel" | "text"> = {
  email: "email",
  whatsapp: "tel",
  facebook: "text",
  instagram: "text",
}

/** Where to send the demo: a channel and the contact for it. */
export function DemoContactFields({
  channel,
  contact,
  invalid,
  onChannelChange,
  onContactChange,
}: {
  channel: DemoChannel
  contact: string
  invalid?: boolean
  onChannelChange: (channel: DemoChannel) => void
  onContactChange: (contact: string) => void
}) {
  return (
    <div className="flex flex-col gap-4">
      <Field>
        <FieldLabel id="demo-channel-label">Send the demo by</FieldLabel>
        <RadioGroup
          aria-labelledby="demo-channel-label"
          value={channel}
          onValueChange={(value) => onChannelChange(value as DemoChannel)}
          className="grid-cols-2 gap-2 sm:grid-cols-4"
        >
          {DEMO_CHANNELS.map((option) => (
            <label
              key={option}
              className="flex cursor-pointer items-center gap-2 rounded-3xl border px-3 py-2 text-sm has-data-checked:bg-muted"
            >
              <RadioGroupItem value={option} />
              {DEMO_CHANNEL_LABEL[option]}
            </label>
          ))}
        </RadioGroup>
      </Field>
      <Field data-invalid={invalid}>
        <FieldLabel htmlFor="demo-contact">{CONTACT_LABEL[channel]}</FieldLabel>
        <Input
          id="demo-contact"
          type={CONTACT_INPUT[channel]}
          value={contact}
          onChange={(event) => onContactChange(event.target.value)}
          autoComplete="off"
          aria-invalid={invalid}
          aria-required
        />
      </Field>
    </div>
  )
}

/** The agreed price for Pending payment, with the amount as it was understood. */
export function PriceField({
  value,
  invalid,
  onChange,
}: {
  value: string
  invalid?: boolean
  onChange: (value: string) => void
}) {
  const parsed = parsePrice(value)
  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor="agreed-price">Agreed price (EUR)</FieldLabel>
      <Input
        id="agreed-price"
        inputMode="decimal"
        value={value}
        placeholder="e.g. 450 or 1.200,50"
        onChange={(event) => onChange(event.target.value)}
        autoComplete="off"
        aria-invalid={invalid}
        aria-required
      />
      {parsed.ok && (
        <FieldDescription aria-live="polite">= {formatMoney(parsed.value)}</FieldDescription>
      )}
    </Field>
  )
}
