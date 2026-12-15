import "server-only"

import { Resend } from "resend"

import type { EmailContent } from "./morning-summary"

/** How long one email may take. A cut-off one can be sent again with the same key. */
const SEND_TIMEOUT_MS = 10_000

export type SendResult = { ok: true } | { ok: false; code: string }

export type SendEmail = (
  to: string,
  content: EmailContent,
  /**
   * Names this email, like "morning/<user>/<day>". Resend remembers it for 24
   * hours, so sending twice with one key delivers one email.
   */
  idempotencyKey: string,
) => Promise<SendResult>

function required(name: "RESEND_API_KEY" | "EMAIL_FROM"): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing env var ${name}`)
  return value
}

/**
 * Sends email through Resend. Throws at once if a setting is missing, so nothing
 * is half done. A failed send returns Resend's error code, never its message:
 * that can contain the address, and callers log the result.
 */
export function createEmailSender(): SendEmail {
  const resend = new Resend(required("RESEND_API_KEY"))
  const from = required("EMAIL_FROM")

  return async (to, content, idempotencyKey) => {
    const { error } = await resend.emails.send(
      { from, to, ...content },
      { idempotencyKey, signal: AbortSignal.timeout(SEND_TIMEOUT_MS) },
    )
    // The key was used with other content: the email went out before, and the list
    // has changed since.
    if (!error || error.name === "invalid_idempotent_request") return { ok: true }
    return { ok: false, code: error.name }
  }
}
