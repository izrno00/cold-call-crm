import { createHash, timingSafeEqual } from "node:crypto"

import { appUrl } from "@/lib/app-url"
import { buildMorningEmail, morningEmailSchema } from "@/lib/email/morning-summary"
import { createEmailSender } from "@/lib/email/resend"
import { createAdminClient } from "@/lib/supabase/admin"

/** Emails go one by one. Whoever is left when time runs out gets theirs at 08:15. */
export const maxDuration = 60

/**
 * POST /api/cron/morning-email, called by the `morning-email` job in the database
 * (Tech.md §7) at :00 and :15 of every hour. Sends the morning summary to
 * everyone whose clock says 08:xx and who hasn't had it today.
 *
 * proxy.ts leaves this path alone, so the bearer secret is the only guard. The
 * answer and the logs hold numbers and error codes only, never an address.
 */
export async function POST(request: Request) {
  if (!isAuthorized(request.headers.get("authorization"))) {
    return Response.json({ error: "unauthorized" }, { status: 401 })
  }

  const baseUrl = appUrl()
  const send = createEmailSender()
  const supabase = createAdminClient()

  const { data: rows, error } = await supabase.rpc("morning_email_recipients")
  if (error) {
    console.error("[morning-email] recipients", error.code)
    return Response.json({ error: "recipients_failed" }, { status: 500 })
  }

  const now = new Date()
  let sent = 0
  const errors: Record<string, number> = {}
  const fail = (code: string) => {
    errors[code] = (errors[code] ?? 0) + 1
  }

  for (const row of rows) {
    // One user's failure mustn't cost the others their email.
    try {
      const mail = morningEmailSchema.parse(row)
      const result = await send(
        mail.email,
        buildMorningEmail(mail, now, baseUrl),
        `morning/${mail.user_id}/${mail.local_day}`,
      )
      if (!result.ok) {
        fail(result.code)
        continue
      }
      sent += 1

      // If this fails, the next run sends again with the same key, which Resend
      // doesn't deliver twice.
      const marked = await supabase.rpc("mark_morning_email_sent", {
        p_user: mail.user_id,
        p_day: mail.local_day,
      })
      if (marked.error) fail("mark_failed")
    } catch {
      // The error itself can quote the row, so it isn't logged.
      fail("unexpected")
    }
  }

  if (Object.keys(errors).length > 0) console.error("[morning-email]", { sent, errors })
  return Response.json({ sent, errors })
}

/** Compares hashes: they have one length, and the time taken says nothing about the secret. */
function isAuthorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret || !header) return false
  const hash = (text: string) => createHash("sha256").update(text).digest()
  return timingSafeEqual(hash(header), hash(`Bearer ${secret}`))
}
