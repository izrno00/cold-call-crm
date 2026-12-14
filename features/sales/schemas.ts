import { z } from "zod"

import { parseAmount } from "@/lib/money-input"

/** Limit of `sales.note` and `commission_payments.note`. */
export const SALE_NOTE_MAX = 2000

/** An amount as typed, turned into a number. */
const amountField = (options: { name: string; allowZero?: boolean }) =>
  z.string().transform((text, ctx) => {
    const amount = parseAmount(text, options)
    if (amount.ok) return amount.value
    ctx.addIssue({ code: "custom", message: amount.error })
    return z.NEVER
  })

/**
 * The Sold and Edit sale form, checked by the form and again by the action. The
 * commission is null for the admin's own sales, which have none. The database
 * checks the rest: the latest allowed day, and what is already paid.
 */
export const saleFormSchema = z.object({
  amount: amountField({ name: "sale amount" }),
  soldOn: z.iso.date("Pick the sale date."),
  commission: amountField({ name: "commission", allowZero: true }).nullable(),
  commissionPaid: z.boolean(),
  note: z.string().max(SALE_NOTE_MAX, "The note is too long."),
})

/** What the form holds: amounts as text. */
export type SaleFormValues = z.input<typeof saleFormSchema>
export type SaleFormField = keyof SaleFormValues
export const SALE_FORM_FIELDS = Object.keys(saleFormSchema.shape) as readonly SaleFormField[]

/**
 * Record payment and Edit payment, checked by the form and again by the action.
 * The database checks the rest: the latest allowed day, and what is still owed.
 */
export const paymentFormSchema = z.object({
  amount: amountField({ name: "amount" }),
  paidOn: z.iso.date("Pick the payment date."),
  note: z.string().max(SALE_NOTE_MAX, "The note is too long."),
})

/** Pay all owed: one date and note for all of them. The amounts are what is owed. */
export const payAllFormSchema = paymentFormSchema.pick({ paidOn: true, note: true })
export type PayAllFormValues = z.input<typeof payAllFormSchema>

/** What the form holds: the amount as text. */
export type PaymentFormValues = z.input<typeof paymentFormSchema>
export type PaymentFormField = keyof PaymentFormValues
export const PAYMENT_FORM_FIELDS = Object.keys(
  paymentFormSchema.shape,
) as readonly PaymentFormField[]
