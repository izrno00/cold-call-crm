import "server-only"

import type { SkippedRow } from "@/lib/csv/import-plan"
import { createClient } from "@/lib/supabase/server"

export type ImportSummary = {
  id: string
  listId: string | null
  fileName: string
  createdAt: string
  totalRows: number
  importedCount: number
  duplicateCount: number
  invalidCount: number
  /** Rows the user unticked (the rest of the skipped rows). */
  untickedCount: number
}

const SUMMARY_COLUMNS =
  "id, list_id, file_name, created_at, total_rows, imported_count, duplicate_count, invalid_count"

type SummaryRow = {
  id: string
  list_id: string | null
  file_name: string
  created_at: string
  total_rows: number
  imported_count: number
  duplicate_count: number
  invalid_count: number
}

function toSummary(row: SummaryRow): ImportSummary {
  return {
    id: row.id,
    listId: row.list_id,
    fileName: row.file_name,
    createdAt: row.created_at,
    totalRows: row.total_rows,
    importedCount: row.imported_count,
    duplicateCount: row.duplicate_count,
    invalidCount: row.invalid_count,
    untickedCount: Math.max(
      0,
      row.total_rows - row.imported_count - row.duplicate_count - row.invalid_count
    ),
  }
}

/** A list's imports, newest first. RLS: owner only. */
export async function listImports(listId: string): Promise<ImportSummary[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("imports")
    .select(SUMMARY_COLUMNS)
    .eq("list_id", listId)
    .order("created_at", { ascending: false })
  if (error) throw new Error(`listImports: ${error.message}`)
  return data.map(toSummary)
}

/** One import's counts, or null if it isn't visible (or isn't a uuid). */
export async function getImportSummary(id: string): Promise<ImportSummary | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("imports")
    .select(SUMMARY_COLUMNS)
    .eq("id", id)
    .maybeSingle()
  if (error) {
    if (error.code === "22P02") return null
    throw new Error(`getImportSummary: ${error.message}`)
  }
  return data ? toSummary(data) : null
}

/** One import with its skipped rows, or null if it isn't visible. */
export async function getImport(
  id: string
): Promise<(ImportSummary & { skippedRows: SkippedRow[] }) | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("imports")
    .select(`${SUMMARY_COLUMNS}, skipped_rows`)
    .eq("id", id)
    .maybeSingle()
  if (error) {
    if (error.code === "22P02") return null
    throw new Error(`getImport: ${error.message}`)
  }
  if (!data) return null
  // Written only by import_leads, from resolveImport's output.
  const skippedRows = Array.isArray(data.skipped_rows)
    ? (data.skipped_rows as unknown as SkippedRow[])
    : []
  return { ...toSummary(data), skippedRows }
}
