import { z } from "zod"

import { leadIdsSchema } from "@/features/leads/schemas"
import { LEAD_STATUSES } from "@/lib/status"

/** Limit of `transfers.note`. */
export const TRANSFER_NOTE_MAX = 1000

/** What is sent: a whole list, or selected leads (one or more). */
export const sendTargetSchema = z.union([
  z.object({ listId: z.uuid() }).strict(),
  z.object({ leadIds: leadIdsSchema }).strict(),
])
export type SendTarget = z.infer<typeof sendTargetSchema>

/** The Send form, checked by the form and again by the action. */
export const sendFormSchema = z.object({
  toUser: z.uuid("Choose who gets the leads."),
  note: z
    .string()
    .trim()
    .max(TRANSFER_NOTE_MAX, `A note can have at most ${TRANSFER_NOTE_MAX} characters.`),
})
export type SendFormValues = z.infer<typeof sendFormSchema>

/** What `send_preview` returns. */
export const sendPreviewSchema = z.object({
  sendable: z.number().int(),
  sold: z.number().int(),
  sending: z.number().int(),
  demo_awaiting: z.number().int(),
  demo_sent: z.number().int(),
  pending_payment: z.number().int(),
  due: z.number().int(),
})

/** What `transfers.status_counts` holds. */
export const statusCountsSchema = z.partialRecord(z.enum(LEAD_STATUSES), z.number().int())

/** Where accepted leads go, checked by the form and again by the action. */
export const acceptFormSchema = z
  .object({ mode: z.enum(["new", "existing"]), listId: z.string() })
  .refine(({ mode, listId }) => mode === "new" || z.uuid().safeParse(listId).success, {
    path: ["listId"],
    message: "Choose a list.",
  })
export type AcceptFormValues = z.infer<typeof acceptFormSchema>

/** What `respond_transfer` returns for an accept. Without a list, the leads were gone. */
export const acceptResultSchema = z.object({
  list_id: z.uuid().nullable(),
  lead_count: z.number().int(),
})

/** What `send_leads` returns. */
export const sendResultSchema = z.object({
  transfer_id: z.uuid(),
  lead_count: z.number().int(),
})
