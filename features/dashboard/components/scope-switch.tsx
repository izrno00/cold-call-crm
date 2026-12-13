"use client"

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { parseScope, SCOPES, type DashboardScope } from "@/lib/dashboard/view"

import { useDashboardView } from "./dashboard-view"

const SCOPE_LABEL: Record<DashboardScope, string> = { me: "Me", team: "Team" }

/** Me or Team, for the admin only (PRD §6.1). It shows a click at once. */
export function ScopeSwitch({ scope }: { scope: DashboardScope }) {
  const { requested, change } = useDashboardView()
  return (
    <Tabs
      value={requested?.scope ?? scope}
      onValueChange={(value) => change({ scope: parseScope(value, true) })}
    >
      <TabsList aria-label="Whose numbers">
        {SCOPES.map((value) => (
          <TabsTrigger key={value} value={value}>
            {SCOPE_LABEL[value]}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}
