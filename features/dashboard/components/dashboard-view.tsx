"use client"

import { useRouter } from "next/navigation"
import { createContext, startTransition, use, useOptimistic } from "react"

import { dashboardSearch, type DashboardView } from "@/lib/dashboard/view"
import { cn } from "@/lib/utils"

type ViewContext = {
  /** What was picked since Me or Team was clicked, while the new numbers load. */
  requested: Partial<DashboardView> | null
  change: (view: Partial<DashboardView>) => void
}

const DashboardViewContext = createContext<ViewContext | null>(null)

/** The dashboard's choices in the URL: Me or Team, and the graph's metric and period. */
export function useDashboardView(): ViewContext {
  const context = use(DashboardViewContext)
  if (!context) throw new Error("useDashboardView needs a DashboardViewProvider")
  return context
}

/**
 * Changes the view. Me / Team loads new numbers; the graph's choices are made
 * from rows that are already here, so they only change the URL.
 */
export function DashboardViewProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  // Back to null by itself once the new numbers are on screen.
  const [requested, setRequested] = useOptimistic<Partial<DashboardView> | null>(null)

  function change(view: Partial<DashboardView>) {
    const { pathname, search } = window.location
    if (view.scope === undefined && requested === null) {
      window.history.replaceState(null, "", pathname + dashboardSearch(search, view))
      return
    }
    // While a scope is loading the URL is still the old one, and replaceState
    // would cancel the navigation. So a graph choice joins it.
    const next = { ...requested, ...view }
    startTransition(() => {
      setRequested(next)
      router.replace(pathname + dashboardSearch(search, next), { scroll: false })
    })
  }

  return (
    <DashboardViewContext value={{ requested, change }}>{children}</DashboardViewContext>
  )
}

/** Sections whose numbers follow Me / Team: dimmed while the new ones load. */
export function ScopeNumbers({ children }: { children: React.ReactNode }) {
  const loading = useDashboardView().requested !== null
  return (
    <div
      aria-busy={loading}
      className={cn("flex flex-col gap-6 transition-opacity", loading && "opacity-50")}
    >
      {children}
    </div>
  )
}
