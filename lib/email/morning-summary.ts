import { z } from "zod"

import { queueSearch } from "../admin/queue"
import { callbackTime, shortDayIn } from "../leads/reminder"
import { leadHref } from "../leads/view"
import { formatCalendarDay, todayIn, toLocalDateTime } from "../time"

const itemSchema = z.object({
  lead_id: z.uuid(),
  list_id: z.uuid(),
  company: z.string(),
  phone: z.string().nullable(),
  kind: z.enum(["callback", "follow_up"]),
  /** When to call back, or the start of the follow-up's due day. */
  at: z.iso.datetime({ offset: true }),
})

/** A row of `morning_email_recipients` (DB.md §6). Each section has its first 10 items. */
export const morningEmailSchema = z.object({
  user_id: z.uuid(),
  email: z.string().min(1),
  username: z.string(),
  timezone: z.string(),
  local_day: z.iso.date(),
  overdue_total: z.number().int(),
  overdue: z.array(itemSchema),
  callbacks_total: z.number().int(),
  callbacks: z.array(itemSchema),
  follow_ups_total: z.number().int(),
  follow_ups: z.array(itemSchema),
  /** Null for a caller. */
  queue_demo: z.number().int().nullable(),
  queue_payment: z.number().int().nullable(),
})

type Item = z.infer<typeof itemSchema>
export type MorningEmail = z.infer<typeof morningEmailSchema>

export type EmailContent = { subject: string; html: string; text: string }

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}

/** "3 callbacks and 2 follow-ups today, 4 overdue". */
function subjectOf(mail: MorningEmail): string {
  const today = [
    mail.callbacks_total > 0 && plural(mail.callbacks_total, "callback"),
    mail.follow_ups_total > 0 && plural(mail.follow_ups_total, "follow-up"),
  ].filter(Boolean)
  const parts = [
    today.length > 0 && `${today.join(" and ")} today`,
    mail.overdue_total > 0 && `${mail.overdue_total} overdue`,
  ].filter(Boolean)
  if (parts.length > 0) return parts.join(", ")
  return `${plural((mail.queue_demo ?? 0) + (mail.queue_payment ?? 0), "lead waits", "leads wait")} for you`
}

/** "4 leads wait for a demo, 2 for payment", or null if none do. */
function queueLine(mail: MorningEmail): string | null {
  const demo = mail.queue_demo ?? 0
  const payment = mail.queue_payment ?? 0
  const waiting = (count: number) => plural(count, "lead waits", "leads wait")
  if (demo === 0) return payment === 0 ? null : `${waiting(payment)} for payment`
  return `${waiting(demo)} for a demo${payment > 0 ? `, ${payment} for payment` : ""}`
}

/** When it is or was. The heading already says what "today" and "due" are about. */
function whenOf(item: Item, section: SectionName, now: Date, timeZone: string): string {
  const at = new Date(item.at)
  if (section === "callbacks") return toLocalDateTime(at, timeZone).time
  if (item.kind === "follow_up") {
    const isToday = todayIn(at, timeZone) === todayIn(now, timeZone)
    const due = `due ${isToday ? "today" : shortDayIn(at, timeZone)}`
    return section === "overdue" ? `Follow-up ${due}` : `D${due.slice(1)}`
  }
  return `Callback ${callbackTime(item.at, now, timeZone).replace("Today", "today")}`
}

/** Dials the first number; a cell from a CSV file can hold several. */
function telHref(phone: string): string | null {
  const number = phone.split(/[,;]/)[0].replace(/[^\d+]/g, "")
  return number ? `tel:${number}` : null
}

const SECTIONS = [
  { name: "overdue", title: "Overdue" },
  { name: "callbacks", title: "Callbacks today" },
  { name: "follow_ups", title: "Follow-ups due" },
] as const
type SectionName = (typeof SECTIONS)[number]["name"]

/** For text and for attributes in double or single quotes. */
export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

/** One line: a name from a CSV file can have line breaks in it. */
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim()

const TEXT = "color: #1f2328;"
const MUTED = "color: #59636e;"
const LINK = "color: #1f2328; text-decoration: underline;"

function link(href: string, label: string, style = LINK): string {
  return `<a href="${escapeHtml(href)}" style="${style}">${escapeHtml(label)}</a>`
}

/**
 * The morning summary (PRD §11.2) as a subject, HTML and plain text. Times are in
 * the user's timezone. `appUrl` has no slash at the end. Every value from the
 * database is escaped: company names come from CSV files.
 */
export function buildMorningEmail(mail: MorningEmail, now: Date, appUrl: string): EmailContent {
  const html: string[] = []
  const text: string[] = []

  const greeting = `Good morning, ${mail.username}.`
  const day = formatCalendarDay(mail.local_day)
  html.push(
    `<p style="margin: 0 0 24px; font-size: 18px; font-weight: 700;">CallScan</p>`,
    `<p style="margin: 0 0 24px; font-size: 15px; line-height: 1.5;">${escapeHtml(greeting)}<br><span style="${MUTED}">${escapeHtml(day)}</span></p>`,
  )
  text.push(greeting, day, "")

  const queue = queueLine(mail)
  if (queue) {
    // Straight to the tab that has some.
    const href = `${appUrl}/admin/queue${queueSearch(mail.queue_demo ? "demo_awaiting" : "pending_payment")}`
    html.push(
      `<p style="margin: 0 0 24px; font-size: 15px; line-height: 1.5;">${escapeHtml(queue)}. ${link(href, "Open the queue")}</p>`,
    )
    text.push(`${queue}.`, href, "")
  }

  for (const { name, title } of SECTIONS) {
    const total = mail[`${name}_total`]
    const items = mail[name]
    if (total === 0) continue

    html.push(`<h2 style="margin: 0 0 8px; font-size: 15px; font-weight: 700;">${title} (${total})</h2>`)
    text.push(`${title.toUpperCase()} (${total})`)
    for (const item of items) {
      const company = oneLine(item.company)
      const href = `${appUrl}${leadHref(item.list_id, item.lead_id)}`
      const when = whenOf(item, name, now, mail.timezone)
      const phone = item.phone && oneLine(item.phone)
      const tel = phone && telHref(phone)
      const phoneHtml = phone && (tel ? link(tel, phone, MUTED) : escapeHtml(phone))
      html.push(
        `<p style="margin: 0 0 12px; font-size: 15px; line-height: 1.5;">${link(href, company, `${LINK} font-weight: 600;`)}<br>` +
          `<span style="font-size: 14px; ${MUTED}">${[escapeHtml(when), phoneHtml].filter(Boolean).join(" · ")}</span></p>`,
      )
      text.push(`- ${[company, when, phone].filter(Boolean).join(" · ")}`, `  ${href}`)
    }
    const more = total - items.length
    if (more > 0) {
      const href = `${appUrl}/dashboard`
      html.push(`<p style="margin: 0 0 12px; font-size: 14px; line-height: 1.5;">${link(href, `and ${more} more`)}</p>`)
      text.push(`- and ${more} more`, `  ${href}`)
    }
    html.push(`<div style="height: 12px; line-height: 12px;">&nbsp;</div>`)
    text.push("")
  }

  const settings = `${appUrl}/settings`
  html.push(
    `<p style="margin: 0; font-size: 13px; line-height: 1.5; ${MUTED}">You can turn this email off in ${link(settings, "Settings", MUTED)}.</p>`,
  )
  text.push("You can turn this email off in Settings.", settings)

  return {
    subject: subjectOf(mail),
    // The same frame as supabase/templates/invite.html.
    html:
      `<div lang="en" style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px; ${TEXT}">\n` +
      `${html.join("\n")}\n</div>`,
    text: `${text.join("\n")}\n`,
  }
}
