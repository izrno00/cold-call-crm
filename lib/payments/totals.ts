export type CommissionTotals = {
  /** Sales with a commission, one of 0 included. */
  sales: number
  earned: number
  paid: number
  owed: number
}

const toCents = (amount: number) => Math.round(amount * 100)

/**
 * Adds up commissions. In whole cents, because adding euros as decimals drifts
 * (0.1 + 0.2 isn't 0.3).
 */
export function commissionTotals(
  rows: readonly { amount: number; paid: number }[],
): CommissionTotals {
  let earned = 0
  let paid = 0
  for (const row of rows) {
    earned += toCents(row.amount)
    paid += toCents(row.paid)
  }
  return {
    sales: rows.length,
    earned: earned / 100,
    paid: paid / 100,
    owed: (earned - paid) / 100,
  }
}
