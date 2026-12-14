import { MoneyCard } from "@/components/money-card"

import type { SalesTotals } from "../queries"

const CARDS = [
  { key: "revenue", title: "Revenue" },
  { key: "commission", title: "Commission" },
  { key: "paid", title: "Paid" },
  { key: "owed", title: "Owed" },
] as const satisfies readonly { key: keyof SalesTotals; title: string }[]

/** The sums of the sales shown, on every page. Paid and owed belong to those sales. */
export function SalesTotalsCards({ totals }: { totals: SalesTotals }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      {CARDS.map(({ key, title }) => (
        <MoneyCard key={key} title={title} amount={totals[key]} />
      ))}
    </div>
  )
}
