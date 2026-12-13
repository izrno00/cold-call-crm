import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { comparisonText, periodTotals, type Metric } from "@/lib/dashboard/period"
import type { DashboardScope } from "@/lib/dashboard/view"
import { cn } from "@/lib/utils"

import { getDashboardCallbacks, getDashboardDaily } from "../queries"

const METRIC_CARDS: readonly { metric: Metric; title: string }[] = [
  { metric: "dials", title: "Dials this month" },
  { metric: "positives", title: "Positive answers" },
  { metric: "sales", title: "Sales this month" },
]

const CALLBACKS_TITLE = "Call later today"

const GRID = "grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4"

/** The four cards at the top of the dashboard (PRD §6.1). */
export async function StatCards({ scope }: { scope: DashboardScope }) {
  const [days, callbacks] = await Promise.all([
    getDashboardDaily(scope),
    getDashboardCallbacks(scope),
  ])

  return (
    <div className={GRID}>
      {METRIC_CARDS.map(({ metric, title }) => {
        const totals = periodTotals(days, metric, "month")
        return (
          <StatCard
            key={metric}
            title={title}
            value={totals.current}
            detail={comparisonText(totals, "month")}
          />
        )
      })}
      <StatCard
        title={CALLBACKS_TITLE}
        value={callbacks.today}
        detail={callbacks.overdue > 0 ? `${callbacks.overdue} overdue` : undefined}
        tinted={callbacks.today > 0}
      />
    </div>
  )
}

function StatCard({
  title,
  value,
  detail,
  tinted = false,
}: {
  title: string
  value: React.ReactNode
  detail?: React.ReactNode
  /** A light red card, for something that needs doing today. */
  tinted?: boolean
}) {
  // Muted text is too faint on the tint in the light theme.
  const textColor = tinted ? "text-foreground" : "text-muted-foreground"
  return (
    <Card
      size="sm"
      className={cn(
        "gap-1",
        tinted && "bg-destructive/10 ring-destructive/20 dark:ring-destructive/30",
      )}
    >
      <CardHeader>
        <CardTitle className={cn("text-sm", textColor)}>{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        <div className="text-3xl font-semibold tracking-tight tabular-nums">{value}</div>
        {detail && <CardDescription className={cn("text-xs", textColor)}>{detail}</CardDescription>}
      </CardContent>
    </Card>
  )
}

export function StatCardsSkeleton() {
  return (
    <div className={GRID}>
      {[...METRIC_CARDS.map((card) => card.title), CALLBACKS_TITLE].map((title) => (
        <StatCard
          key={title}
          title={title}
          value={<Skeleton className="h-9 w-16" />}
          detail={<Skeleton className="h-4 w-full max-w-40" />}
        />
      ))}
    </div>
  )
}
