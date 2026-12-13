import type { Metric, Period } from "./period"

/** Whose numbers: the user's own, or everyone's (admin only, the database refuses others). */
export type DashboardScope = "me" | "team"

/** Whose numbers, and what the comparison graph shows. It lives in the URL, without the defaults. */
export type DashboardView = { scope: DashboardScope; metric: Metric; period: Period }

export const SCOPES: readonly DashboardScope[] = ["me", "team"]
export const METRICS: readonly Metric[] = ["dials", "positives", "sales"]
export const PERIODS: readonly Period[] = ["month", "week"]

export const DEFAULT_DASHBOARD_VIEW: DashboardView = {
  scope: "me",
  metric: "dials",
  period: "month",
}

/**
 * `?scope=`, as `searchParams` or a tab gives it. Only the admin has a team
 * view: from a caller, and for an unknown or missing value, it is "me".
 */
export function parseScope(
  value: string | string[] | null | undefined,
  isAdmin: boolean,
): DashboardScope {
  const scope = Array.isArray(value) ? value[0] : value
  return isAdmin && scope === "team" ? "team" : DEFAULT_DASHBOARD_VIEW.scope
}

/** `?metric=`; an unknown or missing value is the default. */
export function parseMetric(value: string | null | undefined): Metric {
  return METRICS.find((metric) => metric === value) ?? DEFAULT_DASHBOARD_VIEW.metric
}

/** `?period=`; an unknown or missing value is the default. */
export function parsePeriod(value: string | null | undefined): Period {
  return PERIODS.find((period) => period === value) ?? DEFAULT_DASHBOARD_VIEW.period
}

/**
 * The query string after a change: `?metric=sales`, or "" when nothing is
 * left. Defaults are left out and other parameters stay.
 */
export function dashboardSearch(search: string, change: Partial<DashboardView>): string {
  const params = new URLSearchParams(search)
  const view: DashboardView = {
    // Only text here: what a caller may see is decided when the page reads it.
    scope: parseScope(params.get("scope"), true),
    metric: parseMetric(params.get("metric")),
    period: parsePeriod(params.get("period")),
    ...change,
  }
  for (const key of ["scope", "metric", "period"] as const) {
    if (view[key] === DEFAULT_DASHBOARD_VIEW[key]) params.delete(key)
    else params.set(key, view[key])
  }
  const query = params.toString()
  return query ? `?${query}` : ""
}
