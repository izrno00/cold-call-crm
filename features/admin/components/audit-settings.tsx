"use client"

import { startTransition, useOptimistic, useState } from "react"
import { toast } from "sonner"

import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { AUDIT_LIMIT_MAX, parseAuditLimit } from "@/lib/admin/users"

import { updateAuditSettings } from "../actions"
import type { UserStats } from "../queries"
import { AUDIT_LIMIT_ERROR, type AuditSettingsInput } from "../schemas"

/**
 * A user's audits per day and ranking check (PRD §9.6). Each control saves on
 * change. The page's data is the saved value, so a failed save goes back to it.
 */
export function AuditSettings({
  user,
}: {
  user: Pick<UserStats, "user_id" | "is_active" | "audit_daily_limit" | "ranking_check_allowed">
}) {
  const [settings, setSettings] = useOptimistic<AuditSettingsInput>({
    dailyLimit: user.audit_daily_limit,
    rankingAllowed: user.ranking_check_allowed,
  })
  // The number while it is being typed.
  const [draft, setDraft] = useState<string | null>(null)

  /**
   * The controls stay enabled meanwhile: clicking the switch right after typing
   * a number first saves the number (blur), and a disabled switch would swallow
   * the click. Next sends the actions one by one, each with both values.
   */
  function save(change: Partial<AuditSettingsInput>) {
    const next = { ...settings, ...change }
    startTransition(async () => {
      setSettings(next)
      try {
        const result = await updateAuditSettings(user.user_id, next)
        if (result.ok) toast.success("Saved", { id: "audit-settings-saved" })
        else toast.error(result.error)
      } catch {
        toast.error("Couldn't save. Try again.")
      }
    })
  }

  function saveDraft() {
    if (draft === null) return
    setDraft(null)
    const dailyLimit = parseAuditLimit(draft)
    if (dailyLimit === null) toast.error(AUDIT_LIMIT_ERROR, { id: "audit-limit-invalid" })
    else if (dailyLimit !== settings.dailyLimit) save({ dailyLimit })
  }

  const disabled = !user.is_active

  return (
    <div className="flex flex-col gap-3">
      <FieldGroup className="rounded-3xl border p-4">
        <Field orientation="horizontal" data-disabled={disabled}>
          <FieldContent>
            <FieldLabel htmlFor="audit-daily-limit">Audits per day</FieldLabel>
            <FieldDescription id="audit-daily-limit-hint">
              From 0 to {AUDIT_LIMIT_MAX}. 0 means no audits.
            </FieldDescription>
          </FieldContent>
          <Input
            id="audit-daily-limit"
            inputMode="numeric"
            autoComplete="off"
            aria-describedby="audit-daily-limit-hint"
            className="w-20 text-right tabular-nums"
            value={draft ?? String(settings.dailyLimit)}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={saveDraft}
            onKeyDown={(event) => {
              if (event.key === "Enter") saveDraft()
            }}
            disabled={disabled}
          />
        </Field>
        <Field orientation="horizontal" data-disabled={disabled}>
          <FieldContent>
            <FieldLabel htmlFor="ranking-check">Google ranking check</FieldLabel>
            <FieldDescription id="ranking-check-hint">
              Lets them include a Google ranking check in an audit.
            </FieldDescription>
          </FieldContent>
          <Switch
            id="ranking-check"
            aria-describedby="ranking-check-hint"
            checked={settings.rankingAllowed}
            onCheckedChange={(rankingAllowed) => save({ rankingAllowed })}
            disabled={disabled}
          />
        </Field>
      </FieldGroup>
      <p className="text-sm text-muted-foreground">
        Takes effect when web audits are available.
        {disabled && " Reactivate the user to change these settings."}
      </p>
    </div>
  )
}
