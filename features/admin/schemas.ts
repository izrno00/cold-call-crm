import { z } from "zod"

import { AUDIT_LIMIT_MAX } from "@/lib/admin/users"

export const AUDIT_LIMIT_ERROR = `Audits per day must be a whole number from 0 to ${AUDIT_LIMIT_MAX}.`

/** A user's audit settings (PRD §9.6). Always both: the database replaces them together. */
export const auditSettingsSchema = z.object({
  dailyLimit: z
    .number(AUDIT_LIMIT_ERROR)
    .int(AUDIT_LIMIT_ERROR)
    .min(0, AUDIT_LIMIT_ERROR)
    .max(AUDIT_LIMIT_MAX, AUDIT_LIMIT_ERROR),
  rankingAllowed: z.boolean(),
})
export type AuditSettingsInput = z.infer<typeof auditSettingsSchema>

/** What happens to the leads of a deactivated user (PRD §5). */
export const leadsActionSchema = z.enum(["move", "delete"])
export type LeadsAction = z.infer<typeof leadsActionSchema>

/** The Deactivate pop-up. Deleting the leads has to be confirmed with the username. */
export function deactivateFormSchema(username: string) {
  return z
    .object({ leadsAction: leadsActionSchema, confirm: z.string() })
    .refine(
      ({ leadsAction, confirm }) =>
        leadsAction === "move" || confirm.trim().toLowerCase() === username.toLowerCase(),
      { path: ["confirm"], message: `Type ${username} to confirm` },
    )
}
export type DeactivateFormValues = z.infer<ReturnType<typeof deactivateFormSchema>>
