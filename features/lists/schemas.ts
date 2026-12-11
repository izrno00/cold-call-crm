import { z } from "zod"

/** Duplicate list names are allowed (PRD §7.1). Matches the DB check. */
export const LIST_NAME_MAX = 100

export const listNameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter a list name.")
    .max(LIST_NAME_MAX, `Use at most ${LIST_NAME_MAX} characters.`),
})
export type ListNameInput = z.infer<typeof listNameSchema>

/** Leads shown per page on the read-only list page. */
export const LEADS_PAGE_SIZE = 50

/** Statuses that make deleting a list worth a warning (decision 7). */
export const ACTIVE_DELETE_STATUSES = [
  "demo_awaiting",
  "demo_sent",
  "pending_payment",
  "sold",
] as const

/** Lists per merge or export, matching the `merge_lists` cap. */
export const MAX_LISTS_PER_ACTION = 100

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** `?ids=a,b` → distinct valid uuids, in order, at most 100. */
export function parseListIds(raw: string | null): string[] {
  const ids = (raw ?? "")
    .split(",")
    .map((id) => id.trim().toLowerCase())
    .filter((id) => UUID.test(id))
  return [...new Set(ids)].slice(0, MAX_LISTS_PER_ACTION)
}

/** `/lists/export?ids=…` for one or more lists. */
export function exportHref(ids: readonly string[]) {
  return `/lists/export?ids=${ids.join(",")}`
}

export const mergeListsSchema = listNameSchema.extend({
  listIds: z
    .array(z.uuid())
    .min(2, "Select at least 2 lists.")
    .max(MAX_LISTS_PER_ACTION),
})
export type MergeListsInput = z.infer<typeof mergeListsSchema>
