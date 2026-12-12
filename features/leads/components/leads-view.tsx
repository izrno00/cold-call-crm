"use client"

import { RiGroupLine, RiSearchLine } from "@remixicon/react"
import type { RowSelectionState } from "@tanstack/react-table"
import { useRouter } from "next/navigation"
import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { useNow } from "@/hooks/use-now"
import { usePageHidden } from "@/hooks/use-page-hidden"
import { useTransientState } from "@/hooks/use-transient-open"
import type { ActionResult } from "@/lib/action-result"
import { cleanNotes, type ContactField } from "@/lib/leads/form"
import { countLeft, freshRows, mergeServerRows, patchRow, removeRows } from "@/lib/leads/rows"
import {
  changeView,
  DEFAULT_LEAD_VIEW,
  filterKey,
  hasFilters,
  leadViewSearch,
  type LeadView,
  type ViewChange,
} from "@/lib/leads/view"
import type { LeadStatus } from "@/lib/status"
import { cn } from "@/lib/utils"

import { getMatchingLeads, saveLeadNotes, updateLeadContact } from "../actions"
import type { LeadRow } from "../queries"
import { DeleteLeadsDialog, type LeadToDelete } from "./delete-leads-dialog"
import { LeadCard } from "./lead-card"
import { LeadDetails } from "./lead-details"
import { LeadDisplayContext } from "./lead-display-context"
import { LeadFormDialog } from "./lead-form-dialog"
import { LeadSelectionBar } from "./lead-selection-bar"
import { LeadStatusContext } from "./lead-status-context"
import { LeadsDataTable } from "./leads-data-table"
import { LeadsPagination } from "./leads-pagination"
import { LeadsToolbar } from "./leads-toolbar"
import { StatusDialog } from "./status-dialog"
import { useStatusPicker } from "./use-status-picker"

/** Selected lead ids with their status, for the filter they were picked in. */
type Selection = { filter: string; leads: ReadonlyMap<string, LeadStatus> }

/**
 * The lead table with its toolbar, selection and paging. It owns the rows on
 * screen: they start as the server's and are then patched by actions, so a
 * changed row keeps its place even when it leaves the filter. The view itself
 * (search, filters, sort, page) lives in the URL.
 *
 * Without a `listId` it searches all of the user's lists (the Leads page):
 * each lead names its list, and until something is typed `children` (the
 * lists) are shown instead of leads. The search box stays the same element, so
 * it keeps the focus while the two swap.
 */
export function LeadsView({
  listId,
  basePath,
  view,
  rows: serverRows,
  total,
  listTotal,
  timezone,
  serverNow,
  isAdmin,
  emptyAction,
  children,
}: {
  listId?: string
  /** The page's path; the view is added to it as the query string. */
  basePath: string
  view: LeadView
  rows: readonly LeadRow[]
  /** Leads that match the view, on every page. */
  total: number
  /** All leads in the list, filtered or not. */
  listTotal?: number
  /** The user's timezone, for callbacks and the times in the expanded view. */
  timezone: string
  /** The time of the request (`lib/server-now.ts`). */
  serverNow: number
  /** The admin can also set Demo sent. Every lead here is their own. */
  isAdmin: boolean
  /** Shown when there are no leads at all (the Import and Add lead buttons). */
  emptyAction?: React.ReactNode
  /** Shown while there is no search, when searching all lists. */
  children?: React.ReactNode
}) {
  const router = useRouter()
  const now = useNow(serverNow)
  const allLists = listId === undefined
  const idle = allLists && view.q === ""
  const [loading, startLoading] = useTransition()
  // The toolbar shows a click at once, before the new rows arrive.
  const [shownView, setShownView] = useOptimistic(view)
  const [selectingAll, startSelectingAll] = useTransition()

  const search = leadViewSearch(view)
  const filter = filterKey(view)
  const [source, setSource] = useState({ rows: serverRows, search })
  const [state, setState] = useState(() => freshRows(serverRows))
  const [selection, setSelection] = useState<Selection>({ filter, leads: new Map() })
  const [expandedId, setExpandedId] = useState<string | null>(null)
  // Dialogs close when the page is hidden (guides/preserving-ui-state.md).
  const [editing, setEditing] = useTransientState<LeadRow | null>(null)
  const [deleting, setDeleting] = useTransientState<readonly LeadToDelete[] | null>(null)

  // New rows from the server: another view starts over, the same one is merged.
  if (source.rows !== serverRows || source.search !== search) {
    setSource({ rows: serverRows, search })
    setState(
      source.search === search
        ? mergeServerRows(state, serverRows)
        : freshRows(serverRows)
    )
  }
  // The selection survives paging and sorting, but not another filter.
  if (selection.filter !== filter) setSelection({ filter, leads: new Map() })

  const { rows } = state
  const rowsRef = useRef(rows)
  useEffect(() => {
    rowsRef.current = rows
  })
  // A row that left the page (another page, a delete) isn't open any more.
  const openId = rows.some((row) => row.id === expandedId) ? expandedId : null
  const selected = selection.leads
  const selectedIds = useMemo<RowSelectionState>(
    () => Object.fromEntries([...selected.keys()].map((id) => [id, true])),
    [selected]
  )
  const wholePageSelected = rows.length > 0 && rows.every((row) => selected.has(row.id))

  function href(next: LeadView) {
    return basePath + leadViewSearch(next)
  }

  function navigate(next: LeadView, { replace = false, scroll = false } = {}) {
    startLoading(() => {
      setShownView(next)
      if (replace) router.replace(href(next), { scroll })
      else router.push(href(next), { scroll })
    })
  }

  function change(patch: ViewChange, options?: { replace?: boolean }) {
    const next = changeView(shownView, patch)
    // Without a search the Leads page shows the lists, which have no filters.
    navigate(allLists && next.q === "" ? DEFAULT_LEAD_VIEW : next, options)
  }

  // Searching all lists, the filters narrow the search, so it stays.
  const filtersOnly = allLists && hasFilters(view)

  function clearFilters() {
    change(filtersOnly ? { statuses: [], sites: [] } : { q: "", statuses: [], sites: [] })
  }

  function selectIds(ids: RowSelectionState) {
    const statusOf = new Map(rows.map((row) => [row.id, row.status]))
    const leads = new Map<string, LeadStatus>()
    for (const id of Object.keys(ids)) {
      const status = statusOf.get(id) ?? selected.get(id)
      if (ids[id] && status) leads.set(id, status)
    }
    setSelection({ filter, leads })
  }

  function selectRows(changed: readonly LeadRow[], checked: boolean) {
    const leads = new Map(selected)
    for (const row of changed) {
      if (checked) leads.set(row.id, row.status)
      else leads.delete(row.id)
    }
    setSelection({ filter, leads })
  }

  function selectAllMatching() {
    startSelectingAll(async () => {
      try {
        const result = await getMatchingLeads({ listId }, search)
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        const leads = new Map(result.data.map((lead) => [lead.id, lead.status]))
        // Ignored if the filter changed while this was loading.
        setSelection((current) =>
          current.filter === filter ? { filter, leads } : current
        )
      } catch {
        toast.error("Couldn't select the leads. Try again.")
      }
    })
  }

  /** Saves a note. The row is patched at once, so a quick collapse and reopen shows it. */
  async function saveNotes(
    id: string,
    notes: string,
  ): Promise<ActionResult<{ notes: string | null }>> {
    const previous = rowsRef.current.find((row) => row.id === id)?.notes ?? null
    setState((s) => patchRow<LeadRow>(s, id, { notes: cleanNotes(notes) }))
    try {
      const result = await saveLeadNotes(id, notes)
      setState((s) => patchRow<LeadRow>(s, id, { notes: result.ok ? result.data.notes : previous }))
      return result
    } catch (error) {
      setState((s) => patchRow<LeadRow>(s, id, { notes: previous }))
      throw error
    }
  }

  async function saveContact(id: string, patch: Partial<Record<ContactField, string>>) {
    const result = await updateLeadContact(id, patch)
    if (result.ok) setState((s) => patchRow<LeadRow>(s, id, result.data))
    return result
  }

  /** Applies an action's result to a row; a changed status also updates the selection's copy. */
  function patchLead(id: string, patch: Partial<LeadRow>) {
    setState((s) => patchRow<LeadRow>(s, id, patch))
    const { status } = patch
    if (status) {
      setSelection((s) =>
        s.leads.has(id) ? { ...s, leads: new Map(s.leads).set(id, status) } : s
      )
    }
  }

  // The same lead can be on two pages (its list, and the search over all
  // lists), so reload the rows when the user comes back to this one.
  const hiddenRef = usePageHidden(() => router.refresh())

  const picker = useStatusPicker({
    getRow: (id) => rowsRef.current.find((row) => row.id === id),
    patchLead,
    isHidden: () => hiddenRef.current,
    refreshPage: () => router.refresh(),
  })

  function handleDeleted(ids: string[]) {
    const gone = new Set(ids)
    setState((s) => removeRows(s, gone))
    setSelection((s) => ({
      ...s,
      leads: new Map([...s.leads].filter(([id]) => !gone.has(id))),
    }))
    setExpandedId((current) => (current && gone.has(current) ? null : current))
  }

  function deleteSelected() {
    setDeleting([...selected].map(([id, status]) => ({ id, status })))
  }

  function renderDetails(lead: LeadRow) {
    return (
      <LeadDetails
        lead={lead}
        timezone={timezone}
        onSaveNotes={saveNotes}
        onSaveContact={saveContact}
      />
    )
  }

  if (listTotal === 0) {
    return (
      <Empty className="border border-dashed">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <RiGroupLine aria-hidden />
          </EmptyMedia>
          <EmptyTitle>No leads in this list yet</EmptyTitle>
          <EmptyDescription>Leads you import or add show up here.</EmptyDescription>
        </EmptyHeader>
        {emptyAction && <EmptyContent>{emptyAction}</EmptyContent>}
      </Empty>
    )
  }

  return (
    <LeadDisplayContext value={{ now, timezone, showList: allLists }}>
      <LeadStatusContext
        value={{ pick: picker.pick, saving: picker.saving, canSendDemo: isAdmin }}
      >
        <div className="flex flex-col gap-4">
          <LeadsToolbar
            view={shownView}
            total={total}
            listTotal={listTotal}
            searchOnly={idle}
            onChange={change}
            onClear={clearFilters}
          />
          {selected.size > 0 && (
            <LeadSelectionBar
              ids={[...selected.keys()]}
              total={total}
              wholePageSelected={wholePageSelected}
              selectingAll={selectingAll}
              onSelectAll={selectAllMatching}
              onDelete={deleteSelected}
              onClear={() => setSelection({ filter, leads: new Map() })}
            />
          )}
          <div
            aria-busy={loading}
            className={cn("flex flex-col gap-4 transition-opacity", loading && "opacity-50")}
          >
            {idle ? (
              children
            ) : rows.length === 0 ? (
              <Empty className="border border-dashed">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <RiSearchLine aria-hidden />
                  </EmptyMedia>
                  <EmptyTitle>No leads match</EmptyTitle>
                  <EmptyDescription>
                    {allLists && !filtersOnly
                      ? "No lead in your lists has this company, phone or owner name."
                      : "Try another search or fewer filters."}
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button variant="outline" onClick={clearFilters}>
                    {allLists && !filtersOnly ? "Clear search" : "Clear filters"}
                  </Button>
                </EmptyContent>
              </Empty>
            ) : (
              <>
                <div className="hidden md:block">
                  <LeadsDataTable
                    rows={rows}
                    view={shownView}
                    selectedIds={selectedIds}
                    expandedId={openId}
                    onSelectionChange={selectIds}
                    onSortChange={(sort, dir) => change({ sort, dir })}
                    onExpandedChange={setExpandedId}
                    onEdit={setEditing}
                    onDelete={(lead) => setDeleting([{ id: lead.id, status: lead.status }])}
                    renderDetails={renderDetails}
                  />
                </div>
                <div className="flex flex-col gap-3 md:hidden">
                  <label className="flex w-fit items-center gap-3 px-4 text-sm">
                    <Checkbox
                      checked={wholePageSelected}
                      onCheckedChange={(checked) => selectRows(rows, checked)}
                    />
                    Select this page
                  </label>
                  <ul className="flex flex-col gap-3">
                    {rows.map((lead) => (
                      <LeadCard
                        key={lead.id}
                        lead={lead}
                        selected={selected.has(lead.id)}
                        expanded={openId === lead.id}
                        details={renderDetails(lead)}
                        onSelectedChange={(checked) => selectRows([lead], checked)}
                        onToggleExpanded={() =>
                          setExpandedId(openId === lead.id ? null : lead.id)
                        }
                        onEdit={() => setEditing(lead)}
                        onDelete={() => setDeleting([{ id: lead.id, status: lead.status }])}
                      />
                    ))}
                  </ul>
                </div>
                <LeadsPagination
                  view={view}
                  total={total}
                  left={countLeft(state, view)}
                  href={href}
                  onNavigate={(next) => navigate(next, { scroll: true })}
                />
              </>
            )}
          </div>
          {editing && (
            <LeadFormDialog
              mode={{ type: "edit", lead: editing }}
              open
              onOpenChange={(open) => !open && setEditing(null)}
              onSaved={(saved) => {
                if (saved.type !== "edit") return
                setState((s) => patchRow<LeadRow>(s, saved.lead.id, saved.lead))
                toast.success("Lead saved")
              }}
            />
          )}
          <DeleteLeadsDialog
            leads={deleting}
            onOpenChange={(open) => !open && setDeleting(null)}
            onDeleted={handleDeleted}
          />
          <StatusDialog
            popup={picker.popup}
            timezone={timezone}
            busy={picker.popup ? picker.saving.has(picker.popup.lead.id) : false}
            onClose={picker.closePopup}
            onSubmit={picker.submitPopup}
          />
        </div>
      </LeadStatusContext>
    </LeadDisplayContext>
  )
}
