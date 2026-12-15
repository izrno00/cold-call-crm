import { describe, expect, it } from "vitest"

import { demoLink, notificationTarget, type LinkedNotification } from "./target"

const target = (type: LinkedNotification["type"], more: Partial<LinkedNotification> = {}) =>
  notificationTarget({ type, data: {}, lead: null, transfer: null, ...more })

describe("notificationTarget", () => {
  it("opens the lead in its list, only while it is there", () => {
    for (const type of ["demo_sent", "sold", "lead_lost", "sale_cancelled"] as const) {
      expect(target(type, { lead: { id: "lead-1", list_id: "list-1" } })).toBe("/lists/list-1?lead=lead-1")
      expect(target(type)).toBeNull()
    }
  })

  it("opens the pages", () => {
    expect(target("payment_recorded")).toBe("/payments")
    expect(target("transfer_received", { transfer: { source_list_id: "list-1" } })).toBe("/lists")
  })

  it("opens the sent list, or the Leads page when it is gone", () => {
    for (const type of ["transfer_accepted", "transfer_declined"] as const) {
      expect(target(type, { transfer: { source_list_id: "list-1" } })).toBe("/lists/list-1")
      expect(target(type, { transfer: { source_list_id: null } })).toBe("/lists")
      expect(target(type)).toBe("/lists")
    }
  })

  it("opens the queue on the right tab", () => {
    expect(target("queue_new", { data: { status: "demo_awaiting" } })).toBe("/admin/queue")
    expect(target("queue_new", { data: { status: "pending_payment" } })).toBe(
      "/admin/queue?tab=pending_payment",
    )
    expect(target("queue_new")).toBe("/admin/queue")
  })

  it("opens nothing for a type it doesn't know", () => {
    expect(target("audit_finished")).toBeNull()
    expect(target("from_the_future" as LinkedNotification["type"])).toBeNull()
  })
})

describe("demoLink", () => {
  it("is only for Demo sent, and only a web address", () => {
    const data = (demo_link: string | null) => ({ demo_link })
    expect(demoLink({ type: "demo_sent", data: data("https://demo.test/1") })).toBe("https://demo.test/1")
    expect(demoLink({ type: "sold", data: data("https://demo.test/1") })).toBeNull()
    expect(demoLink({ type: "demo_sent", data: data("javascript:alert(1)") })).toBeNull()
    expect(demoLink({ type: "demo_sent", data: data(null) })).toBeNull()
    expect(demoLink({ type: "demo_sent", data: null })).toBeNull()
  })
})
