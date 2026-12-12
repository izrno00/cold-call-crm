import { describe, expect, it } from "vitest"

import {
  changeView,
  DEFAULT_LEAD_VIEW,
  filterKey,
  goToPage,
  hasFilters,
  isFiltered,
  leadViewSearch,
  pageCount,
  pageRange,
  parseLeadView,
  viewOffset,
  type LeadView,
} from "./view"

const view = (change: Partial<LeadView>): LeadView => ({ ...DEFAULT_LEAD_VIEW, ...change })

describe("parseLeadView", () => {
  it("gives the default view for an empty URL", () => {
    expect(parseLeadView({})).toEqual(DEFAULT_LEAD_VIEW)
  })

  it("reads every parameter", () => {
    expect(
      parseLeadView({
        q: " Ćosić ",
        status: "lost,new",
        site: "booking",
        sort: "last_call",
        dir: "desc",
        page: "3",
        shift: "12",
      }),
    ).toEqual({
      q: "Ćosić",
      statuses: ["new", "lost"],
      sites: ["booking"],
      sort: "last_call",
      dir: "desc",
      page: 3,
      shift: 12,
    })
  })

  it("drops unknown and broken values", () => {
    expect(
      parseLeadView({
        status: "new,nope,new",
        site: "ftp",
        sort: "owner_id",
        dir: "down",
        page: "-2",
        shift: "1e3",
      }),
    ).toEqual(view({ statuses: ["new"] }))
    expect(parseLeadView({ page: "0" }).page).toBe(1)
    expect(parseLeadView({ page: "2.5" }).page).toBe(1)
    expect(parseLeadView({ page: "999999999" }).page).toBe(100_000)
  })

  it("uses the first value of a repeated parameter", () => {
    expect(parseLeadView({ q: ["a", "b"] }).q).toBe("a")
  })

  it("keeps shift within the earlier pages", () => {
    expect(parseLeadView({ shift: "10" }).shift).toBe(0)
    expect(parseLeadView({ page: "2", shift: "80" }).shift).toBe(50)
  })
})

describe("leadViewSearch", () => {
  it("is empty for the default view", () => {
    expect(leadViewSearch(DEFAULT_LEAD_VIEW)).toBe("")
  })

  it("round-trips", () => {
    const v = view({
      q: "a&b, č",
      statuses: ["new", "no_answer"],
      sites: ["web", "none"],
      sort: "callback",
      dir: "desc",
      page: 2,
      shift: 7,
    })
    const search = leadViewSearch(v)
    expect(search).toContain("status=new,no_answer")
    expect(parseLeadView(Object.fromEntries(new URLSearchParams(search)))).toEqual(v)
  })

  it("keeps newest first apart from the file order", () => {
    expect(leadViewSearch(view({ dir: "desc" }))).toBe("?sort=added&dir=desc")
  })
})

describe("changing the view", () => {
  const base = view({ q: "ana", sort: "city", page: 3, shift: 5 })

  it("filterKey ignores the sort and the page", () => {
    expect(filterKey(base)).toBe(
      filterKey({ ...base, sort: "company", dir: "desc", page: 1, shift: 0 }),
    )
    expect(filterKey(base)).not.toBe(filterKey({ ...base, statuses: ["new"] }))
  })

  it("isFiltered looks at search and filters only", () => {
    expect(isFiltered(view({ sort: "city", page: 2 }))).toBe(false)
    expect(isFiltered(view({ sites: ["web"] }))).toBe(true)
    expect(isFiltered(view({ q: "salon" }))).toBe(true)
  })

  it("hasFilters ignores the search", () => {
    expect(hasFilters(view({ q: "salon", sort: "city" }))).toBe(false)
    expect(hasFilters(view({ q: "salon", statuses: ["new"] }))).toBe(true)
    expect(hasFilters(view({ sites: ["web"] }))).toBe(true)
  })

  it("changeView goes back to page 1", () => {
    expect(changeView(base, { statuses: ["new"] })).toEqual({
      ...base,
      statuses: ["new"],
      page: 1,
      shift: 0,
    })
  })
})

describe("paging", () => {
  it("counts pages and ranges", () => {
    expect(pageCount(0)).toBe(1)
    expect(pageCount(50)).toBe(1)
    expect(pageCount(51)).toBe(2)
    expect(pageRange(view({}), 59)).toEqual({ from: 1, to: 50 })
    expect(pageRange(view({ page: 2 }), 59)).toEqual({ from: 51, to: 59 })
    expect(pageRange(view({ page: 3 }), 59)).toBeNull()
    expect(pageRange(view({}), 0)).toBeNull()
  })

  it("doesn't skip leads that moved up because earlier ones left the filter", () => {
    // 120 New leads. The whole first page is called, so 70 still match.
    const page2 = goToPage(view({ statuses: ["new"] }), 2, 50)
    expect(page2).toMatchObject({ page: 2, shift: 50 })
    expect(viewOffset(page2)).toBe(0)
    expect(pageRange(page2, 70)).toEqual({ from: 1, to: 50 })
    expect(pageCount(70, page2.shift)).toBe(3)

    // 10 more are called on page 2: its other 40 come first, then page 3.
    const page3 = goToPage(page2, 3, 10)
    expect(viewOffset(page3)).toBe(40)
    expect(pageRange(page3, 60)).toEqual({ from: 41, to: 60 })
  })

  it("doesn't add this page's rows when going back", () => {
    expect(goToPage(view({ page: 3, shift: 20 }), 2, 10).shift).toBe(20)
    expect(goToPage(view({ page: 3, shift: 20 }), 1, 10).shift).toBe(0)
  })
})
