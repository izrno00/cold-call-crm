import type { LeadDraft } from "./map-row"

export type InFileDuplicate = {
  /** Row number of the earlier row this one duplicates. */
  of: number
  by: "place_id" | "phone"
}

type DedupeInput = Pick<LeadDraft, "rowNumber" | "place_id" | "phone_normalized">

/**
 * Finds rows that repeat an earlier row of the same file, by `place_id`
 * first and then `phone_normalized`. Only first occurrences register their
 * keys, so a row is always matched to a row that is imported. Pass the
 * rows that would be imported (not the ones already skipped). Returns
 * later row number → the earlier row.
 */
export function findInFileDuplicates(
  drafts: readonly DedupeInput[],
): Map<number, InFileDuplicate> {
  const byPlace = new Map<string, number>()
  const byPhone = new Map<string, number>()
  const duplicates = new Map<number, InFileDuplicate>()

  for (const draft of drafts) {
    const placeMatch = draft.place_id ? byPlace.get(draft.place_id) : undefined
    if (placeMatch !== undefined) {
      duplicates.set(draft.rowNumber, { of: placeMatch, by: "place_id" })
      continue
    }
    const phoneMatch = draft.phone_normalized
      ? byPhone.get(draft.phone_normalized)
      : undefined
    if (phoneMatch !== undefined) {
      duplicates.set(draft.rowNumber, { of: phoneMatch, by: "phone" })
      continue
    }
    if (draft.place_id) byPlace.set(draft.place_id, draft.rowNumber)
    if (draft.phone_normalized) byPhone.set(draft.phone_normalized, draft.rowNumber)
  }

  return duplicates
}
