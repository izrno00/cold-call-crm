import { FigureCard } from "@/components/figure-card"
import { formatMoney } from "@/lib/money"

/** One sum of money with its name, for the row of totals at the top of a page. */
export function MoneyCard({
  title,
  amount,
  className,
}: {
  title: string
  amount: number
  className?: string
}) {
  return (
    <FigureCard title={title} className={className}>
      {formatMoney(amount)}
    </FigureCard>
  )
}
