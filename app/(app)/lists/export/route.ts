import type { NextRequest } from "next/server"

import { getExportLists } from "@/features/lists/queries"
import { parseListIds } from "@/features/lists/schemas"
import { getCurrentUser } from "@/lib/auth"
import { buildExportCsv, contentDisposition, exportFileName } from "@/lib/csv/export"
import { createClient } from "@/lib/supabase/server"
import { DEFAULT_TIMEZONE } from "@/lib/timezones"

/**
 * GET /lists/export?ids=<id>[,<id>…] → a CSV download (PRD §7.1). Uses the
 * RLS client: lists the user doesn't own return nothing, and a 404 if none
 * are left. Several lists go into one file with a leading `list` column.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser()
  const ids = parseListIds(request.nextUrl.searchParams.get("ids"))
  if (ids.length === 0) return notFound()

  const supabase = await createClient()
  const [lists, { data: profile }] = await Promise.all([
    getExportLists(ids),
    supabase.from("profiles").select("timezone").eq("id", user.id).maybeSingle(),
  ])
  if (lists.length === 0) return notFound()

  const timeZone = profile?.timezone ?? DEFAULT_TIMEZONE
  const csv = buildExportCsv(lists, timeZone)
  const fileName = exportFileName(
    lists.map((l) => l.name),
    new Date(),
    timeZone,
  )

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": contentDisposition(fileName),
      "Cache-Control": "private, no-store",
    },
  })
}

function notFound() {
  return new Response("List not found.", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  })
}
