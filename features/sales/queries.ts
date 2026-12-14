import "server-only"

import { ALL_TIME, firstDay, lastDay, type MonthFilter } from "@/lib/months"
import { SALES_PAGE_SIZE, type SalesView } from "@/lib/sales/view"
import type { LeadStatus } from "@/lib/status"
import type { Tables } from "@/lib/supabase/database.types"
import { createClient } from "@/lib/supabase/server"

/** One payment on a commission. */
export type CommissionPayment = {
  id: string
  amount: number
  /** A calendar day, `2026-12-14`. */
  paid_on: string
  /** The caller sees it too. */
  note: string | null
}

export type SaleCommission = {
  id: string
  amount: number
  paid: number
  owed: number
  /** Newest first. */
  payments: CommissionPayment[]
}

/** A sale with its seller and commission (`sales_overview`). Admin only. */
export type SaleRow = {
  id: string
  /** Null when the lead was deleted. */
  lead_id: string | null
  company: string
  seller_id: string
  seller_username: string | null
  seller_active: boolean
  sale_amount: number
  /** A calendar day, `2026-12-14`. */
  sold_on: string
  note: string | null
  /** Null for the admin's own sales. */
  commission: SaleCommission | null
  /** The status Cancel sale puts the lead back to; null when the lead was deleted. */
  previous_status: LeadStatus | null
}

/** Every column of a view is nullable in the generated types; these aren't in the tables behind it. */
function toSaleRow(row: Tables<"sales_overview">, payments: CommissionPayment[]): SaleRow {
  return {
    id: row.id!,
    lead_id: row.lead_id,
    company: row.company!,
    seller_id: row.seller_id!,
    seller_username: row.seller_username,
    seller_active: row.seller_active!,
    sale_amount: row.sale_amount!,
    sold_on: row.sold_on!,
    note: row.note,
    commission: row.commission_id
      ? {
          id: row.commission_id,
          amount: row.commission!,
          paid: row.paid!,
          owed: row.owed!,
          payments,
        }
      : null,
    previous_status: row.previous_status,
  }
}

/** The payments of one page of sales, by commission, newest first. */
async function listPaymentsOf(commissionIds: string[]): Promise<Map<string, CommissionPayment[]>> {
  const payments = new Map<string, CommissionPayment[]>()
  if (commissionIds.length === 0) return payments

  const supabase = await createClient()
  const { data, error } = await supabase
    .from("commission_payments")
    .select("id, commission_id, amount, paid_on, note")
    .in("commission_id", commissionIds)
    .order("paid_on", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id")
  if (error) throw new Error(`listPaymentsOf: ${error.message}`)

  for (const { commission_id, ...payment } of data) {
    const list = payments.get(commission_id)
    if (list) list.push(payment)
    else payments.set(commission_id, [payment])
  }
  return payments
}

/**
 * One page of a month's sales with their payments, newest first: everyone's, or
 * one seller's. RLS gives rows to the admin only.
 */
export async function listSales(
  { month, page }: SalesView,
  sellerId?: string,
): Promise<SaleRow[]> {
  const supabase = await createClient()
  const offset = (page - 1) * SALES_PAGE_SIZE

  let query = supabase.from("sales_overview").select("*")
  if (sellerId) query = query.eq("seller_id", sellerId)
  if (month !== ALL_TIME) {
    query = query.gte("sold_on", firstDay(month)).lte("sold_on", lastDay(month))
  }
  const { data, error } = await query
    .order("sold_on", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id")
    .range(offset, offset + SALES_PAGE_SIZE - 1)

  if (error) throw new Error(`listSales: ${error.message}`)
  const payments = await listPaymentsOf(
    data.flatMap((row) => (row.commission_id ? [row.commission_id] : [])),
  )
  return data.map((row) => toSaleRow(row, payments.get(row.commission_id ?? "") ?? []))
}

/** How many sales one seller has, over all time. */
export async function countSales(sellerId: string): Promise<number> {
  const supabase = await createClient()
  const { count, error } = await supabase
    .from("sales")
    .select("id", { count: "exact", head: true })
    .eq("seller_id", sellerId)
  if (error) throw new Error(`countSales: ${error.message}`)
  return count ?? 0
}

export type SalesTotals = {
  sales: number
  revenue: number
  commission: number
  paid: number
  owed: number
}

/** The sums of a month's sales, or of all sales. Paid and owed belong to those sales. */
export async function getSalesTotals(month: MonthFilter): Promise<SalesTotals> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .rpc("sales_totals", month === ALL_TIME ? {} : { p_month: firstDay(month) })
    .single()
  if (error) throw new Error(`getSalesTotals: ${error.message}`)
  return data
}

/** The day of the oldest sale, for the month list. Null without sales. */
export async function getFirstSaleDay(): Promise<string | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("sales")
    .select("sold_on")
    .order("sold_on")
    .limit(1)
    .maybeSingle()
  if (error) throw new Error(`getFirstSaleDay: ${error.message}`)
  return data?.sold_on ?? null
}
