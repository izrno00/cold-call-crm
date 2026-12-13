"use client"

import { useSearchParams } from "next/navigation"
import { CartesianGrid, Line, LineChart, XAxis, YAxis, type DotItemDotProps } from "recharts"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  chartPoints,
  comparisonText,
  countText,
  periodTotals,
  type DailyRow,
  type Metric,
  type Period,
} from "@/lib/dashboard/period"
import { METRICS, parseMetric, parsePeriod, PERIODS } from "@/lib/dashboard/view"
import { cn } from "@/lib/utils"

import { useDashboardView } from "./dashboard-view"

const METRIC_LABEL: Record<Metric, string> = {
  dials: "Dials",
  positives: "Positive answers",
  sales: "Sales",
}

const PERIOD_LABEL: Record<Period, string> = { month: "Month", week: "Week" }

/** The class in `ui/chart.tsx` that should colour these misses them in Recharts 3.8. */
const AXIS_TEXT = { fill: "var(--muted-foreground)" }

const CHART_SIZE = "aspect-auto h-64 w-full sm:h-72"

/** This period before the last one, in the legend and the tooltip. */
const currentFirst = (item: { dataKey?: unknown }) => (item.dataKey === "current" ? 0 : 1)

function chartConfig(period: Period) {
  return {
    // No single chart token is readable on both the white and the dark card.
    current: {
      label: `This ${period}`,
      theme: { light: "var(--chart-5)", dark: "var(--chart-2)" },
    },
    previous: { label: `Last ${period}`, color: "var(--muted-foreground)" },
    previousRest: { label: `Last ${period}`, color: "var(--muted-foreground)" },
  } satisfies ChartConfig
}

/**
 * This month or week so far against the previous one, as running totals
 * (PRD §6.2). The choice lives in the URL and is made from rows that are
 * already here, so switching loads nothing.
 */
export function ComparisonChart({ days }: { days: DailyRow[] }) {
  const searchParams = useSearchParams()
  const { requested, change } = useDashboardView()
  const metric = requested?.metric ?? parseMetric(searchParams.get("metric"))
  const period = requested?.period ?? parsePeriod(searchParams.get("period"))

  const totals = periodTotals(days, metric, period)
  const count = countText(totals.current, metric)
  const comparison = comparisonText(totals, period).replace(/^The/, "the")

  const points = chartPoints(days, metric, period)
  const today = points.findLastIndex((point) => point.current !== null)
  // All zeros has no scale of its own; this keeps the line on the bottom.
  const flat = points.every((point) => !point.current && !point.previous && !point.previousRest)

  return (
    <Card>
      <CardHeader className="gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Tabs value={metric} onValueChange={(value) => change({ metric: parseMetric(value) })}>
            <TabsList aria-label="Metric">
              {METRICS.map((value) => (
                <TabsTrigger key={value} value={value}>
                  {METRIC_LABEL[value]}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <Tabs value={period} onValueChange={(value) => change({ period: parsePeriod(value) })}>
            <TabsList aria-label="Period">
              {PERIODS.map((value) => (
                <TabsTrigger key={value} value={value}>
                  {PERIOD_LABEL[value]}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
        <CardTitle className="font-normal text-muted-foreground" aria-live="polite">
          <span className="font-semibold text-foreground">{count}</span>, {comparison}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ChartContainer
          config={chartConfig(period)}
          className={cn(
            CHART_SIZE,
            "rounded-md has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
          )}
        >
          <LineChart
            accessibilityLayer
            aria-label={`Line graph of ${METRIC_LABEL[metric].toLowerCase()} added up day by day, this ${period} and last ${period}. ${count}, ${comparison}. Use the arrow keys to read each day.`}
            data={points}
            // Room for the last day's label; without it Recharts drops others too.
            margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
          >
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              tick={AXIS_TEXT}
              interval={period === "week" ? 0 : "equidistantPreserveStart"}
            />
            <YAxis
              width="auto"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              tick={AXIS_TEXT}
              allowDecimals={false}
              domain={[0, flat ? 4 : "auto"]}
            />
            <ChartTooltip
              content={({ active, label, payload }) => (
                <ChartTooltipContent
                  active={active}
                  label={label}
                  // Both grey lines have a value on the day they meet.
                  payload={payload
                    .filter(
                      (item) => item.dataKey !== "previousRest" || item.payload.previous === null,
                    )
                    .sort((a, b) => currentFirst(a) - currentFirst(b))}
                  labelFormatter={(day) => (period === "month" ? `Day ${day}` : day)}
                />
              )}
            />
            <ChartLegend
              itemSorter={currentFirst}
              content={<ChartLegendContent />}
            />
            {/* Drawn in this order, so this period is on top. */}
            <Line
              dataKey="previousRest"
              type="linear"
              stroke="var(--color-previousRest)"
              strokeOpacity={0.45}
              strokeWidth={2}
              dot={false}
              activeDot={{ strokeWidth: 0 }}
              legendType="none"
              isAnimationActive={false}
            />
            <Line
              dataKey="previous"
              type="linear"
              stroke="var(--color-previous)"
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
            <Line
              dataKey="current"
              type="linear"
              stroke="var(--color-current)"
              strokeWidth={3}
              dot={(props: DotItemDotProps) => <TodayDot key={props.key} {...props} today={today} />}
              isAnimationActive={false}
            />
          </LineChart>
        </ChartContainer>
      </CardContent>
    </Card>
  )
}

/** Marks where this period's line has got to. On the 1st it is the whole line. */
function TodayDot({ cx, cy, index, today }: DotItemDotProps & { today: number }) {
  if (index !== today) return null
  return (
    <circle cx={cx} cy={cy} r={5} fill="var(--color-current)" stroke="var(--card)" strokeWidth={2} />
  )
}

export function ComparisonChartSkeleton() {
  return (
    <Card>
      <CardHeader className="gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Skeleton className="h-9 w-64 rounded-full" />
          <Skeleton className="h-9 w-32 rounded-full" />
        </div>
        <Skeleton className="h-6 w-full max-w-80" />
      </CardHeader>
      <CardContent>
        <Skeleton className={CHART_SIZE} />
      </CardContent>
    </Card>
  )
}
