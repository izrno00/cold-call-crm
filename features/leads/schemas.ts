import { z } from "zod"

import { DEMO_LINK_MAX, DEMO_NOTE_MAX, parseDemoLink } from "@/lib/leads/status-pick"
import { AMOUNT_MAX } from "@/lib/money-input"
import { Constants } from "@/lib/supabase/database.types"
import {
  CONTACT_FIELDS,
  LEAD_FORM_FIELDS,
  leadFromForm,
  NOTES_MAX,
  type LeadFormValues,
} from "@/lib/leads/form"

/** Leads per bulk action (select all matching, export, delete). */
export const MAX_SELECTED_LEADS = 2000

/** Where a bulk action looks: one list, or all the user's leads. */
export const leadScopeSchema = z.object({ listId: z.uuid().optional() })
export type LeadScope = z.infer<typeof leadScopeSchema>

export const leadIdsSchema = z.array(z.uuid()).min(1).max(MAX_SELECTED_LEADS)

/**
 * The Add / Edit lead form. The per-field rules live in `lib/leads/form.ts`
 * (shared with the server), so the form and the Server Action can't disagree.
 * `phoneRequired` is false only when editing a lead that has no phone.
 */
export function leadFormSchema({ phoneRequired }: { phoneRequired: boolean }) {
  // The length cap here only bounds the request; the real limits are per field.
  const text = z.string().max(10_000)
  return z
    .object(
      Object.fromEntries(LEAD_FORM_FIELDS.map((field) => [field, text])) as Record<
        keyof LeadFormValues,
        typeof text
      >,
    )
    .superRefine((values, ctx) => {
      const result = leadFromForm(values, { phoneRequired })
      if (result.ok) return
      for (const [field, message] of Object.entries(result.errors)) {
        ctx.addIssue({ code: "custom", path: [field], message })
      }
    })
}

export const leadNotesSchema = z.string().max(NOTES_MAX * 2)

/** One contact field per call from the expanded view. */
export const contactPatchSchema = z
  .object(
    Object.fromEntries(CONTACT_FIELDS.map((field) => [field, z.string().max(5000)])) as Record<
      (typeof CONTACT_FIELDS)[number],
      z.ZodString
    >,
  )
  .partial()
  .strict()

export type SaveLeadOptions = { allowDuplicate?: boolean }

const notesField = z.string().max(NOTES_MAX * 2)
const channelField = z.enum(Constants.public.Enums.demo_channel)
const contactField = z.string().trim().min(1, "Enter the contact.").max(500)

/**
 * A status pick with what its pop-up collected (`StatusPick` in
 * `lib/leads/status-pick.ts`). The database checks the same rules again.
 */
export const statusPickSchema = z.discriminatedUnion("status", [
  z.object({ status: z.enum(["new", "no_answer"]) }).strict(),
  z
    .object({
      status: z.literal("call_later"),
      callbackAt: z.iso.datetime(),
      notes: notesField.optional(),
    })
    .strict(),
  z
    .object({
      status: z.literal("demo_awaiting"),
      channel: channelField,
      contact: contactField,
      notes: notesField.optional(),
    })
    .strict(),
  z
    .object({
      status: z.literal("demo_sent"),
      link: z
        .string()
        .max(DEMO_LINK_MAX)
        .refine((link) => parseDemoLink(link).ok, "Enter a valid demo link."),
      demoNote: z.string().max(DEMO_NOTE_MAX, "The note is too long."),
      notes: notesField.optional(),
    })
    .strict(),
  z
    .object({
      status: z.literal("pending_payment"),
      channel: channelField,
      contact: contactField,
      price: z.number().positive("The price must be more than 0.").max(AMOUNT_MAX),
      notes: notesField.optional(),
    })
    .strict(),
  z
    .object({
      status: z.literal("lost"),
      reason: z.enum(Constants.public.Enums.lost_reason).nullable(),
      notes: notesField.optional(),
    })
    .strict(),
])

const nullableText = z.string().nullable()

/**
 * The lead fields `set_lead_status` and `undo_status_change` return: the row
 * is patched with them instead of being fetched again.
 */
export const leadStatusPatchSchema = z.object({
  status: z.enum(Constants.public.Enums.lead_status),
  callback_at: nullableText,
  demo_channel: channelField.nullable(),
  demo_contact: nullableText,
  demo_link: nullableText,
  demo_note: nullableText,
  demo_sent_at: nullableText,
  agreed_price: z.number().nullable(),
  lost_reason: z.enum(Constants.public.Enums.lost_reason).nullable(),
  follow_up_at: nullableText,
  call_count: z.number().int(),
  last_call_at: nullableText,
  last_call_status: z.enum(Constants.public.Enums.lead_status).nullable(),
  notes: nullableText,
  email: nullableText,
  facebook_url: nullableText,
  instagram_url: nullableText,
})
export type LeadStatusPatch = z.infer<typeof leadStatusPatchSchema>

export const setLeadStatusResultSchema = z.object({
  change_id: z.number().int(),
  lead: leadStatusPatchSchema,
})

export const changeIdSchema = z.number().int().positive()
