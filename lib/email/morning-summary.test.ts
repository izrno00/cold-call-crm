import { describe, expect, it } from "vitest"

import { buildMorningEmail, escapeHtml, morningEmailSchema, type MorningEmail } from "./morning-summary"

const APP = "https://app.test"
const LIST = "11111111-1111-4111-8111-111111111111"
const LEAD = "22222222-2222-4222-8222-222222222222"
/** Wednesday, 16 December 2026, 08:00 in Zagreb. */
const NOW = new Date("2026-12-16T07:00:00Z")

type Item = MorningEmail["overdue"][number]

const item = (values: Partial<Item> = {}): Item => ({
  lead_id: LEAD,
  list_id: LIST,
  company: "Salon Ana",
  phone: "099 123 4567",
  kind: "callback",
  at: "2026-12-16T13:30:00+00:00",
  ...values,
})

const mail = (values: Partial<MorningEmail> = {}): MorningEmail => ({
  user_id: "33333333-3333-4333-8333-333333333333",
  email: "ana@example.com",
  username: "ana",
  timezone: "Europe/Zagreb",
  local_day: "2026-12-16",
  overdue_total: 0,
  overdue: [],
  callbacks_total: 0,
  callbacks: [],
  follow_ups_total: 0,
  follow_ups: [],
  queue_demo: null,
  queue_payment: null,
  ...values,
})

const build = (values: Partial<MorningEmail>, now = NOW) => buildMorningEmail(mail(values), now, APP)

describe("subject", () => {
  const subject = (callbacks: number, followUps: number, overdue: number, demo = 0, payment = 0) =>
    build({
      callbacks_total: callbacks,
      follow_ups_total: followUps,
      overdue_total: overdue,
      queue_demo: demo,
      queue_payment: payment,
    }).subject

  it("counts today's work, then what is overdue", () => {
    expect(subject(3, 2, 0)).toBe("3 callbacks and 2 follow-ups today")
    expect(subject(3, 2, 4)).toBe("3 callbacks and 2 follow-ups today, 4 overdue")
    expect(subject(1, 0, 0)).toBe("1 callback today")
    expect(subject(0, 1, 2)).toBe("1 follow-up today, 2 overdue")
    expect(subject(0, 0, 4)).toBe("4 overdue")
  })

  it("names the queue only when there is nothing else", () => {
    expect(subject(0, 0, 0, 4, 2)).toBe("6 leads wait for you")
    expect(subject(0, 0, 0, 0, 1)).toBe("1 lead waits for you")
    expect(subject(1, 0, 0, 4, 2)).toBe("1 callback today")
  })
})

describe("items", () => {
  it("shows the company, the time and the phone, with both links", () => {
    const { html, text } = build({ callbacks_total: 1, callbacks: [item()] })
    expect(text).toContain("CALLBACKS TODAY (1)\n- Salon Ana · 14:30 · 099 123 4567\n")
    expect(text).toContain(`${APP}/lists/${LIST}?lead=${LEAD}`)
    expect(html).toContain(`href="${APP}/lists/${LIST}?lead=${LEAD}"`)
    expect(html).toContain('href="tel:0991234567"')
  })

  it("uses the user's timezone", () => {
    const { text } = build({ timezone: "America/New_York", callbacks_total: 1, callbacks: [item()] })
    expect(text).toContain("Salon Ana · 08:30 ·")
  })

  it("says what an overdue item is, and since when", () => {
    const { text } = build({
      overdue_total: 3,
      overdue: [
        item({ kind: "follow_up", at: "2026-12-12T23:00:00+00:00" }),
        item({ at: "2026-12-15T15:00:00+00:00" }),
        item({ at: "2026-12-16T06:30:00.123456+00:00" }),
      ],
    })
    expect(text).toContain("Salon Ana · Follow-up due 13 Dec ·")
    expect(text).toContain("Salon Ana · Callback 15 Dec, 16:00 ·")
    expect(text).toContain("Salon Ana · Callback today 07:30 ·")
  })

  it("gives a follow-up its due day", () => {
    const { text } = build({
      follow_ups_total: 2,
      follow_ups: [
        item({ kind: "follow_up", at: "2026-12-14T23:00:00+00:00" }),
        item({ kind: "follow_up", at: "2026-12-15T23:00:00+00:00" }),
      ],
    })
    expect(text).toContain("FOLLOW-UPS DUE (2)\n- Salon Ana · Due 15 Dec ·")
    expect(text).toContain("Salon Ana · Due today ·")
  })

  it("leaves out a missing phone, and dials the first of several", () => {
    const none = build({ callbacks_total: 1, callbacks: [item({ phone: null })] })
    expect(none.text).toContain("- Salon Ana · 14:30\n")
    expect(none.html).not.toContain("tel:")
    const two = build({ callbacks_total: 1, callbacks: [item({ phone: "+385 99 111, 01 222" })] })
    expect(two.html).toContain('href="tel:+38599111"')
    const words = build({ callbacks_total: 1, callbacks: [item({ phone: "ask Ana" })] })
    expect(words.html).toContain("ask Ana")
    expect(words.html).not.toContain("tel:")
  })
})

describe("sections", () => {
  it("leaves out empty ones", () => {
    const { html, text } = build({ callbacks_total: 1, callbacks: [item()] })
    for (const body of [html, text]) {
      expect(body).not.toMatch(/overdue/i)
      expect(body).not.toMatch(/follow-ups/i)
      expect(body).not.toMatch(/queue/i)
    }
  })

  it("links to the dashboard for the rest of a long one", () => {
    const { html, text } = build({ overdue_total: 15, overdue: Array.from({ length: 10 }, () => item()) })
    expect(text).toContain(`- and 5 more\n  ${APP}/dashboard`)
    expect(html).toContain(`<a href="${APP}/dashboard"`)
    const all = build({ overdue_total: 10, overdue: Array.from({ length: 10 }, () => item()) })
    expect(all.text).not.toContain("more")
  })

  it("names the day and how to turn it off", () => {
    const { text } = build({ callbacks_total: 1, callbacks: [item()] })
    expect(text).toMatch(/^Good morning, ana\.\nWed, 16 Dec 2026\n/)
    expect(text).toContain(`You can turn this email off in Settings.\n${APP}/settings`)
  })
})

describe("the admin's queue", () => {
  const line = (queue_demo: number, queue_payment: number) =>
    build({ queue_demo, queue_payment }).text.split("\n").slice(3, 5)

  it("says who waits for what, and links to the tab that has some", () => {
    expect(line(4, 2)).toEqual(["4 leads wait for a demo, 2 for payment.", `${APP}/admin/queue`])
    expect(line(1, 0)).toEqual(["1 lead waits for a demo.", `${APP}/admin/queue`])
    expect(line(0, 2)).toEqual(["2 leads wait for payment.", `${APP}/admin/queue?tab=pending_payment`])
  })

  it("is left out when it is empty", () => {
    const { text } = build({ queue_demo: 0, queue_payment: 0, callbacks_total: 1, callbacks: [item()] })
    expect(text).not.toContain("queue")
  })
})

describe("values from the database", () => {
  it("are escaped in the HTML", () => {
    const company = `<img src=x onerror="alert(1)"> & 'Sons'`
    const { html } = build({
      username: "<b>ana</b>",
      callbacks_total: 1,
      callbacks: [item({ company, phone: '"><script>1</script>' })],
    })
    expect(html).not.toMatch(/<(img|script|b)\b/)
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;Sons&#39;")
    expect(escapeHtml(`<a href="x">'&amp;'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&#39;&amp;amp;&#39;&lt;/a&gt;",
    )
  })

  it("stay on one line", () => {
    const { text } = build({ callbacks_total: 1, callbacks: [item({ company: "Salon\r\nAna" })] })
    expect(text).toContain("- Salon Ana · 14:30")
  })
})

describe("morningEmailSchema", () => {
  it("takes a row as the database returns it, and refuses a broken one", () => {
    const row = mail({ callbacks_total: 1, callbacks: [item({ at: "2026-12-16T13:30:00.123456+00:00" })] })
    expect(morningEmailSchema.safeParse(row).success).toBe(true)
    expect(morningEmailSchema.safeParse({ ...row, local_day: null }).success).toBe(false)
    expect(morningEmailSchema.safeParse({ ...row, callbacks: [item({ at: "soon" })] }).success).toBe(false)
  })
})
