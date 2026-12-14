"use server"

import { refresh } from "next/cache"
import { z } from "zod"

import { leadStatusPatchSchema, type LeadStatusPatch } from "@/features/leads/schemas"
import type { ActionResult } from "@/lib/action-result"
import { getCurrentUser } from "@/lib/auth"
import { createClient } from "@/lib/supabase/server"

import {
  payAllFormSchema,
  paymentFormSchema,
  type PayAllFormValues,
  saleFormSchema,
  type PaymentFormField,
  type PaymentFormValues,
  type SaleFormField,
  type SaleFormValues,
} from "./schemas"

const NOT_ALLOWED = { ok: false, error: "Only the admin can manage sales." } as const
const SAVE_ERROR = { ok: false, error: "Couldn't save the sale. Try again." } as const
const CANCEL_ERROR = { ok: false, error: "Couldn't cancel the sale. Try again." } as const
const PAYMENT_ERROR = { ok: false, error: "Couldn't save the payment. Try again." } as const
const PAY_ALL_ERROR = { ok: false, error: "Couldn't save the payments. Try again." } as const
const DELETE_ERROR = { ok: false, error: "Couldn't delete the payment. Try again." } as const

/** The database functions check this again. */
async function isAdmin() {
  const user = await getCurrentUser()
  return user.role === "admin"
}

/** The field of the sale form a database message is about ("The commission can't be less than…"). */
function saleField(message: string): SaleFormField | undefined {
  if (/\bcommission\b/.test(message)) return "commission"
  if (/\bsale amount\b/.test(message)) return "amount"
  if (/\bsale date\b/.test(message)) return "soldOn"
  if (/\bnote\b/.test(message)) return "note"
}

/** The same for the payment form ("That is more than what is owed"). */
function paymentField(message: string): PaymentFormField | undefined {
  if (/\bpayment date\b/.test(message)) return "paidOn"
  if (/\bnote\b/.test(message)) return "note"
  if (/\b(amount|owed)\b/.test(message)) return "amount"
}

type Failure = Extract<ActionResult, { ok: false }>

/** A refusal of the money functions as a message for the admin. */
function refusal(
  error: { code?: string; message: string },
  fallback: Failure,
  fieldOf: (message: string) => string | undefined = saleField,
): Failure {
  switch (error.code) {
    case "42501":
      return NOT_ALLOWED
    case "P0002":
      if (error.message.startsWith("Lead")) {
        return { ok: false, error: "This lead no longer exists." }
      }
      if (error.message.startsWith("Payment")) {
        return { ok: false, error: "This payment no longer exists." }
      }
      // Also for a commission: it goes only together with its sale.
      return { ok: false, error: "This sale no longer exists." }
    // The functions word these themselves, without the full stop.
    case "55000":
      return { ok: false, error: `${error.message}.` }
    case "22023":
      return { ok: false, error: `${error.message}.`, field: fieldOf(error.message) }
    default:
      return fallback
  }
}

/** The first problem zod found, with its field. */
function invalid(error: z.ZodError): Failure {
  const issue = error.issues[0]
  return { ok: false, error: issue.message, field: String(issue.path[0] ?? "") || undefined }
}

/**
 * The generated types don't say which parameters may be null: the commission
 * has no default, so for the admin's own sales null is sent.
 */
const nullable = <T>(value: T | null) => value as T

/**
 * Marks a lead Sold (PRD §9.5): the sale, its commission and, when it is
 * already paid, the payment. Returns the lead's new fields. No `refresh()`: the
 * row is patched on the client, like after a status pick.
 */
export async function markSold(
  leadId: string,
  values: SaleFormValues,
): Promise<ActionResult<{ lead: LeadStatusPatch }>> {
  if (!(await isAdmin())) return NOT_ALLOWED
  const parsed = saleFormSchema.safeParse(values)
  if (!parsed.success) return invalid(parsed.error)
  if (!z.uuid().safeParse(leadId).success) return SAVE_ERROR
  const sale = parsed.data

  const supabase = await createClient()
  const { data, error } = await supabase.rpc("mark_sold", {
    p_lead_id: leadId,
    p_sale_amount: sale.amount,
    p_commission: nullable(sale.commission),
    p_sold_on: sale.soldOn,
    p_note: sale.note,
    p_commission_paid: sale.commissionPaid,
  })
  if (error) {
    console.error("[markSold]", error.code)
    return refusal(error, SAVE_ERROR)
  }

  const result = z.object({ lead: leadStatusPatchSchema }).safeParse(data)
  if (!result.success) {
    console.error("[markSold] unexpected result")
    return { ok: false, error: "Marked as Sold. Reload the page to see it." }
  }
  return { ok: true, data: result.data }
}

/** Edits a sale: amount, date, commission and note. */
export async function updateSale(saleId: string, values: SaleFormValues): Promise<ActionResult> {
  if (!(await isAdmin())) return NOT_ALLOWED
  const parsed = saleFormSchema.safeParse(values)
  if (!parsed.success) return invalid(parsed.error)
  if (!z.uuid().safeParse(saleId).success) return SAVE_ERROR
  const sale = parsed.data

  const supabase = await createClient()
  const { error } = await supabase.rpc("update_sale", {
    p_sale_id: saleId,
    p_sale_amount: sale.amount,
    p_commission: nullable(sale.commission),
    p_sold_on: sale.soldOn,
    p_note: sale.note,
  })
  if (error) {
    console.error("[updateSale]", error.code)
    return refusal(error, SAVE_ERROR)
  }
  refresh()
  return { ok: true }
}

/**
 * Cancels a sale: the lead goes back to its earlier status, and the sale and
 * its commission are deleted. Refused while payments are recorded.
 */
export async function cancelSale(saleId: string): Promise<ActionResult> {
  if (!(await isAdmin())) return NOT_ALLOWED
  if (!z.uuid().safeParse(saleId).success) return CANCEL_ERROR

  const supabase = await createClient()
  const { error } = await supabase.rpc("cancel_sale", { p_sale_id: saleId })
  if (error) {
    console.error("[cancelSale]", error.code)
    return refusal(error, CANCEL_ERROR)
  }
  refresh()
  return { ok: true }
}

/** Records a payment on a commission: all that is owed, or a part of it (PRD §9.5). */
export async function recordPayment(
  commissionId: string,
  values: PaymentFormValues,
): Promise<ActionResult> {
  if (!(await isAdmin())) return NOT_ALLOWED
  const parsed = paymentFormSchema.safeParse(values)
  if (!parsed.success) return invalid(parsed.error)
  if (!z.uuid().safeParse(commissionId).success) return PAYMENT_ERROR
  const payment = parsed.data

  const supabase = await createClient()
  const { error } = await supabase.rpc("record_commission_payment", {
    p_commission_id: commissionId,
    p_amount: payment.amount,
    p_paid_on: payment.paidOn,
    p_note: payment.note,
  })
  if (error) {
    console.error("[recordPayment]", error.code)
    return refusal(error, PAYMENT_ERROR, paymentField)
  }
  refresh()
  return { ok: true }
}

/**
 * Pay all owed (PRD §9.5): a payment on each of a user's open commissions, with
 * one date and note. `expectedTotal` is the total the admin saw. If something
 * else is owed by now, nothing is paid and the page shows the new amounts.
 */
export async function payAllOwed(
  userId: string,
  values: PayAllFormValues,
  expectedTotal: number,
): Promise<ActionResult> {
  if (!(await isAdmin())) return NOT_ALLOWED
  const parsed = payAllFormSchema.safeParse(values)
  if (!parsed.success) return invalid(parsed.error)
  const target = z.object({ userId: z.uuid(), total: z.number().positive() })
  if (!target.safeParse({ userId, total: expectedTotal }).success) return PAY_ALL_ERROR

  const supabase = await createClient()
  const { error } = await supabase.rpc("pay_all_commissions", {
    p_user: userId,
    p_paid_on: parsed.data.paidOn,
    p_note: parsed.data.note,
    p_expected_total: expectedTotal,
  })
  if (error) {
    console.error("[payAllOwed]", error.code)
    if (error.code === "55000") {
      refresh()
      return { ok: false, error: "The amount changed. Check it again." }
    }
    return refusal(error, PAY_ALL_ERROR, paymentField)
  }
  refresh()
  return { ok: true }
}

/** Edits a payment: amount, date and note. */
export async function updatePayment(
  paymentId: string,
  values: PaymentFormValues,
): Promise<ActionResult> {
  if (!(await isAdmin())) return NOT_ALLOWED
  const parsed = paymentFormSchema.safeParse(values)
  if (!parsed.success) return invalid(parsed.error)
  if (!z.uuid().safeParse(paymentId).success) return PAYMENT_ERROR
  const payment = parsed.data

  const supabase = await createClient()
  const { error } = await supabase.rpc("update_commission_payment", {
    p_payment_id: paymentId,
    p_amount: payment.amount,
    p_paid_on: payment.paidOn,
    p_note: payment.note,
  })
  if (error) {
    console.error("[updatePayment]", error.code)
    return refusal(error, PAYMENT_ERROR, paymentField)
  }
  refresh()
  return { ok: true }
}

/** Deletes a payment, so its amount is owed again. */
export async function deletePayment(paymentId: string): Promise<ActionResult> {
  if (!(await isAdmin())) return NOT_ALLOWED
  if (!z.uuid().safeParse(paymentId).success) return DELETE_ERROR

  const supabase = await createClient()
  const { error } = await supabase.rpc("delete_commission_payment", { p_payment_id: paymentId })
  if (error) {
    console.error("[deletePayment]", error.code)
    return refusal(error, DELETE_ERROR)
  }
  refresh()
  return { ok: true }
}
