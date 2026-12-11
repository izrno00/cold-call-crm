"use server"

import { redirect } from "next/navigation"

import type { ActionResult } from "@/lib/action-result"
import { getCurrentUser } from "@/lib/auth"
import {
  analyzeRows,
  applyTeamMatches,
  duplicateLookupKeys,
  resolveImport,
  type DuplicateKeyMatch,
  type RowDecision,
  type SkippedRow,
} from "@/lib/csv/import-plan"
import type { Json } from "@/lib/supabase/database.types"
import { createClient } from "@/lib/supabase/server"

import { getImport } from "./queries"
import {
  duplicateCheckSchema,
  importInputSchema,
  type DuplicateCheckInput,
  type ImportInput,
} from "./schemas"

type Supabase = Awaited<ReturnType<typeof createClient>>

async function findDuplicates(
  supabase: Supabase,
  input: DuplicateCheckInput
): Promise<DuplicateKeyMatch[] | null> {
  if (input.placeIds.length === 0 && input.phones.length === 0) return []
  const { data, error } = await supabase.rpc("find_duplicates", {
    p_place_ids: input.placeIds,
    p_phones: input.phones,
  })
  if (error) {
    console.error("[find_duplicates]", error.code)
    return null
  }
  return data
}

/**
 * Team-wide duplicate check for the import preview. Returns only where each
 * key already exists (list name, owner's username), never lead data.
 */
export async function checkDuplicates(
  input: DuplicateCheckInput
): Promise<ActionResult<DuplicateKeyMatch[]>> {
  await getCurrentUser()
  const parsed = duplicateCheckSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Couldn't check for duplicates." }

  const supabase = await createClient()
  const matches = await findDuplicates(supabase, parsed.data)
  if (!matches) return { ok: false, error: "Couldn't check for duplicates. Try again." }
  return { ok: true, data: matches }
}

/**
 * Imports the previewed file. The server maps every row again (so the
 * browser can't fake the classification) and repeats the duplicate check;
 * a ticked row that became a duplicate since the preview is skipped unless
 * the user chose to import it anyway. On success it redirects to the list,
 * which shows the result.
 */
export async function importLeads(input: ImportInput): Promise<ActionResult> {
  await getCurrentUser()
  const parsed = importInputSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: "The file couldn't be sent. Choose it again and retry." }
  }
  const { target, fileName, rows } = parsed.data

  const supabase = await createClient()
  const analyzed = analyzeRows(rows.map(({ rowNumber, data }) => ({ rowNumber, data })))
  const matches = await findDuplicates(supabase, duplicateLookupKeys(analyzed))
  if (!matches) return { ok: false, error: "Couldn't check for duplicates. Try again." }

  const decisions = new Map<number, RowDecision>(
    rows.map((r) => [r.rowNumber, { include: r.include, override: r.override }])
  )
  const { drafts, skipped } = resolveImport(applyTeamMatches(analyzed, matches), decisions)
  if (drafts.length === 0) {
    return {
      ok: false,
      error: rows.some((r) => r.include)
        ? "Nothing left to import: the ticked rows are now duplicates."
        : "Tick at least one row to import.",
    }
  }

  const { data, error } = await supabase.rpc("import_leads", {
    p_target:
      target.mode === "new"
        ? { mode: "new", name: target.name }
        : { mode: "existing", list_id: target.listId },
    p_file_name: fileName,
    // `rowNumber` is ignored by the RPC's jsonb_to_recordset.
    p_rows: drafts as unknown as Json,
    p_skipped: skipped as unknown as Json,
    p_total: rows.length,
  })
  if (error) {
    console.error("[importLeads]", error.code)
    if (error.code === "42501") {
      return { ok: false, error: "That list no longer exists. Choose another one." }
    }
    if (error.code === "55000") {
      return {
        ok: false,
        error: "That list has leads being sent to another user. Try again once the transfer is done.",
      }
    }
    return { ok: false, error: "Couldn't import the file. Try again." }
  }

  const result = data as { list_id: string; import_id: string }
  redirect(`/lists/${result.list_id}?import=${result.import_id}`)
}

export type SkippedRowsResult = { fileName: string; rows: SkippedRow[] }

/** An import's skipped rows, for the "View skipped rows" sheet. */
export async function loadSkippedRows(
  importId: string
): Promise<ActionResult<SkippedRowsResult>> {
  await getCurrentUser()
  const found = await getImport(importId)
  if (!found) return { ok: false, error: "This import no longer exists." }
  // Only what the sheet shows, to keep the response small.
  const rows = found.skippedRows.map((s) => ({
    ...s,
    data: {
      name: s.data?.name,
      phone: s.data?.phone,
      business_status: s.data?.business_status,
    },
  }))
  return { ok: true, data: { fileName: found.fileName, rows } }
}
