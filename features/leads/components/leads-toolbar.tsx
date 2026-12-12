"use client"

import {
  RiArrowUpDownLine,
  RiCloseLine,
  RiFilter3Line,
  RiGlobalLine,
  RiSearchLine,
} from "@remixicon/react"
import { useEffect, useEffectEvent, useState } from "react"

import { StatusBadge } from "@/components/status-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { WebsiteBadge } from "@/components/website-badge"
import { useTransientOpen } from "@/hooks/use-transient-open"
import {
  hasFilters,
  isFiltered,
  LEAD_SORT_LABEL,
  LEAD_SORTS,
  type LeadSort,
  type LeadView,
  type SortDir,
  type ViewChange,
} from "@/lib/leads/view"
import { cleanQuery, SEARCH_MAX } from "@/lib/search"
import { LEAD_STATUSES, WEBSITE_KINDS } from "@/lib/status"

const SEARCH_DELAY_MS = 300

const number = new Intl.NumberFormat("en-GB")

/** Search, filters, sort and the "12 of 143 leads" line. */
export function LeadsToolbar({
  view,
  total,
  listTotal,
  searchOnly = false,
  onChange,
  onClear,
}: {
  view: LeadView
  /** Leads that match the view. */
  total: number
  /** All leads in the list, filtered or not. Left out when searching all lists. */
  listTotal?: number
  /** Only the search box: nothing is searched yet on the Leads page. */
  searchOnly?: boolean
  onChange: (change: ViewChange, options?: { replace?: boolean }) => void
  onClear: () => void
}) {
  const allLists = listTotal === undefined
  const filtered = isFiltered(view)
  const canClear = allLists ? hasFilters(view) : filtered
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox
          value={view.q}
          placeholder={allLists ? "Search all your leads" : "Company, phone or owner"}
          label={`Search ${allLists ? "all your leads" : "leads"} by company, phone or owner name`}
          onSearch={(q) => onChange({ q }, { replace: true })}
        />
        {!searchOnly && (
          <>
            <FilterMenu
              label="Status"
              icon={<RiFilter3Line aria-hidden data-icon="inline-start" />}
              options={LEAD_STATUSES}
              selected={view.statuses}
              onChange={(statuses) => onChange({ statuses })}
              renderOption={(status) => <StatusBadge status={status} />}
            />
            <FilterMenu
              label="Website"
              icon={<RiGlobalLine aria-hidden data-icon="inline-start" />}
              options={WEBSITE_KINDS}
              selected={view.sites}
              onChange={(sites) => onChange({ sites })}
              renderOption={(kind) => <WebsiteBadge kind={kind} />}
            />
            <SortMenu view={view} onChange={onChange} />
          </>
        )}
      </div>
      {!searchOnly && (
        <div className="flex min-h-8 flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span aria-live="polite">
            {allLists ? (
              `${number.format(total)} ${total === 1 ? "lead" : "leads"} found in all lists`
            ) : (
              <>
                {filtered && `${number.format(total)} of `}
                {number.format(listTotal)} {listTotal === 1 ? "lead" : "leads"}
              </>
            )}
          </span>
          {canClear && (
            <Button variant="ghost" size="sm" onClick={onClear}>
              <RiCloseLine aria-hidden data-icon="inline-start" />
              Clear filters
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

function SearchBox({
  value,
  placeholder,
  label,
  onSearch,
}: {
  value: string
  placeholder: string
  label: string
  onSearch: (q: string) => void
}) {
  const [text, setText] = useState(value)
  // The last search this box knows about: sent by it, or read from the URL.
  const [sent, setSent] = useState(value)
  const [lastValue, setLastValue] = useState(value)

  // The search changed some other way (Back, Clear filters): show it.
  if (value !== lastValue) {
    setLastValue(value)
    if (value !== sent) {
      setSent(value)
      setText(value)
    }
  }

  const search = useEffectEvent((q: string) => {
    setSent(q)
    onSearch(q)
  })

  useEffect(() => {
    const q = cleanQuery(text)
    if (q === sent) return
    const timer = setTimeout(() => search(q), SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [text, sent])

  return (
    <InputGroup className="w-full sm:w-72">
      <InputGroupAddon>
        <RiSearchLine aria-hidden />
      </InputGroupAddon>
      <InputGroupInput
        type="text"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        maxLength={SEARCH_MAX}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
      />
      {text && (
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="icon-xs"
            aria-label="Clear search"
            onClick={() => setText("")}
          >
            <RiCloseLine aria-hidden />
          </InputGroupButton>
        </InputGroupAddon>
      )}
    </InputGroup>
  )
}

function FilterMenu<T extends string>({
  label,
  icon,
  options,
  selected,
  onChange,
  renderOption,
}: {
  label: string
  icon: React.ReactNode
  options: readonly T[]
  selected: readonly T[]
  onChange: (selected: T[]) => void
  renderOption: (option: T) => React.ReactNode
}) {
  const [open, setOpen] = useTransientOpen()

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger render={<Button variant="outline" />}>
        {icon}
        {label}
        {selected.length > 0 && (
          <Badge variant="secondary">
            {selected.length}
            <span className="sr-only"> selected</span>
          </Badge>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {options.map((option) => (
          <DropdownMenuCheckboxItem
            key={option}
            checked={selected.includes(option)}
            onCheckedChange={(checked) =>
              onChange(
                options.filter((o) => (o === option ? checked : selected.includes(o)))
              )
            }
          >
            {renderOption(option)}
          </DropdownMenuCheckboxItem>
        ))}
        {selected.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => onChange([])}>Show all</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function SortMenu({
  view,
  onChange,
}: {
  view: LeadView
  onChange: (change: ViewChange) => void
}) {
  const [open, setOpen] = useTransientOpen()

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" aria-label={`Sort: ${LEAD_SORT_LABEL[view.sort]}`} />
        }
      >
        <RiArrowUpDownLine aria-hidden data-icon="inline-start" />
        {view.sort === "added" ? "Sort" : LEAD_SORT_LABEL[view.sort]}
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuGroup>
          <DropdownMenuLabel>Sort by</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={view.sort}
            onValueChange={(sort: LeadSort) =>
              // Like the Calls header: the latest call first.
              onChange({ sort, dir: sort === "last_call" ? "desc" : "asc" })
            }
          >
            {LEAD_SORTS.map((sort) => (
              <DropdownMenuRadioItem key={sort} value={sort}>
                {LEAD_SORT_LABEL[sort]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup
          value={view.dir}
          onValueChange={(dir: SortDir) => onChange({ dir })}
          aria-label="Direction"
        >
          <DropdownMenuRadioItem value="asc">Ascending</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="desc">Descending</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
