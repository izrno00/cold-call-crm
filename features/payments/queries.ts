import "server-only"

import { commissionTotals, type CommissionTotals } from "@/lib/payments/totals"
import { PAYMENTS_PAGE_SIZE } from "@/lib/payments/view"
import type { Tables } from "@/lib/supabase/database.types"
import { createClient } from "@/lib/supabase/server"

// What one user earns. Nothing here reads `sales`, which holds the sale amount
// and the admin's note. Every query filters by user, because the admin's read
// policies return everyone's rows.

/** PostgREST returns at most 1,000 rows per request. */
const READ_PAGE_SIZE = 1000

/**
 * What a user has earned, been paid and is owed, over all their sales. The admin
 * can ask for any user; RLS gives a caller only their own.
 */
export async function getCommissionTotals(userId: string): Promise<CommissionTotals> {
  const supabase = await createClient()
  const rows: { amount: number; paid: number }[] = []
  for (let from = 0; ; from += READ_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("commission_balances")
      .select("amount, paid")
      .eq("user_id", userId)
      .order("id")
      .range(from, from + READ_PAGE_SIZE - 1)
    if (error) throw new Error(`getCommissionTotals: ${error.message}`)
    for (const row of data) rows.push({ amount: row.amount!, paid: row.paid! })
    if (data.length < READ_PAGE_SIZE) return commissionTotals(rows)
  }
}

/** A sale as its caller sees it: the commission, never the sale amount. */
export type CommissionRow = {
  id: string
  company: string
  /** A calendar day, `2026-12-14`. */
  sold_on: string
  amount: number
  paid: number
  owed: number
}

const COMMISSION_SELECT = "id, company, sold_on, amount, paid, owed"

/** Every column of a view is nullable in the generated types; these never are. */
function toCommissionRow(
  row: Pick<
    Tables<"commission_balances">,
    "id" | "company" | "sold_on" | "amount" | "paid" | "owed"
  >,
): CommissionRow {
  return {
    id: row.id!,
    company: row.company!,
    sold_on: row.sold_on!,
    amount: row.amount!,
    paid: row.paid!,
    owed: row.owed!,
  }
}

/** Every commission a user is still owed something on, oldest sale first. */
export async function listOpenCommissions(userId: string): Promise<CommissionRow[]> {
  const supabase = await createClient()
  const out: CommissionRow[] = []
  for (;;) {
    let query = supabase
      .from("commission_balances")
      .select(COMMISSION_SELECT)
      .eq("user_id", userId)
      .gt("owed", 0)
    // After the last id, not by offset: one that is paid between two requests
    // would move the rest up, and one of them would be skipped.
    const last = out.at(-1)
    if (last) query = query.gt("id", last.id)
    const { data, error } = await query.order("id").limit(READ_PAGE_SIZE)
    if (error) throw new Error(`listOpenCommissions: ${error.message}`)
    out.push(...data.map(toCommissionRow))
    if (data.length < READ_PAGE_SIZE) break
  }
  return out.sort((a, b) => a.sold_on.localeCompare(b.sold_on) || a.id.localeCompare(b.id))
}

/** One page of a user's commissions, newest sale first. */
export async function listCommissions(userId: string, page: number): Promise<CommissionRow[]> {
  const supabase = await createClient()
  const offset = (page - 1) * PAYMENTS_PAGE_SIZE
  const { data, error } = await supabase
    .from("commission_balances")
    .select(COMMISSION_SELECT)
    .eq("user_id", userId)
    .order("sold_on", { ascending: false })
    .order("id")
    .range(offset, offset + PAYMENTS_PAGE_SIZE - 1)
  if (error) throw new Error(`listCommissions: ${error.message}`)
  return data.map(toCommissionRow)
}

export type PaymentRow = {
  id: string
  /** A calendar day, `2026-12-14`. */
  paid_on: string
  amount: number
  note: string | null
  /** The sale it was paid for. */
  company: string
}

/** One page of the payments a user got, newest first. */
export async function listPayments(userId: string, page: number): Promise<PaymentRow[]> {
  const supabase = await createClient()
  const offset = (page - 1) * PAYMENTS_PAGE_SIZE
  const { data, error } = await supabase
    .from("commission_payments")
    .select("id, paid_on, amount, note, commissions!inner(company)")
    .eq("user_id", userId)
    .order("paid_on", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id")
    .range(offset, offset + PAYMENTS_PAGE_SIZE - 1)
  if (error) throw new Error(`listPayments: ${error.message}`)
  return data.map(({ commissions, ...payment }) => ({ ...payment, company: commissions.company }))
}

/** How many payments a user got, for the page links. */
export async function countPayments(userId: string): Promise<number> {
  const supabase = await createClient()
  const { count, error } = await supabase
    .from("commission_payments")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
  if (error) throw new Error(`countPayments: ${error.message}`)
  return count ?? 0
}
