import { describe, expect, it } from "vitest"

import { Constants, type Json } from "../supabase/database.types"
import { describeNotification, type NotificationType } from "./describe"

const ZAGREB = "Europe/Zagreb"
const say = (type: NotificationType, data: Json, timeZone = ZAGREB) => {
  const { title, detail } = describeNotification({ type, data }, timeZone)
  // Intl puts a no-break space before the euro sign.
  return [title, detail].map((text) => text?.replaceAll(" ", " ") ?? null)
}
const FALLBACK = ["You have a new notification", null]

describe("describeNotification", () => {
  it("Demo sent names the follow-up day in the user's timezone", () => {
    const data = {
      company: "Salon Ana",
      demo_link: "https://demo.test",
      follow_up_at: "2026-12-15T23:00:00+00:00",
    }
    expect(say("demo_sent", data)).toEqual(["Demo sent to Salon Ana", "Follow up on 16 Dec"])
    expect(say("demo_sent", data, "America/New_York")[1]).toBe("Follow up on 15 Dec")
    expect(say("demo_sent", { company: "Salon Ana", follow_up_at: "soon" })).toEqual([
      "Demo sent to Salon Ana",
      null,
    ])
  })

  it("Sold shows the commission, and whether it is paid", () => {
    const sold = (commission: number, paid: boolean) =>
      say("sold", { company: "Salon Ana", commission, paid })
    expect(sold(200, true)).toEqual(["Salon Ana was marked Sold", "Your commission: 200,00 €, paid"])
    expect(sold(80.5, false)[1]).toBe("Your commission: 80,50 €")
    expect(sold(0, false)[1]).toBeNull()
  })

  it("Lost shows the reason, if there is one", () => {
    const lost = (lost_reason: string | null) => say("lead_lost", { company: "Salon Ana", lost_reason })
    expect(lost("too_expensive")).toEqual(["Salon Ana was marked Lost", "Too expensive"])
    expect(lost(null)[1]).toBeNull()
    expect(lost("a_new_reason")[1]).toBeNull()
  })

  it("a cancelled sale", () => {
    expect(say("sale_cancelled", { company: "Salon Ana" })).toEqual([
      "The sale to Salon Ana was cancelled",
      "Its commission was removed",
    ])
  })

  it("a payment is for one company or for several sales", () => {
    expect(say("payment_recorded", { company: "Salon Ana", amount: 1450, sales: 1 })).toEqual([
      "You were paid 1.450,00 €",
      "For Salon Ana",
    ])
    expect(say("payment_recorded", { amount: 450, sales: 3 })[1]).toBe("For 3 sales")
  })

  it("a whole list has its name, selected leads their number", () => {
    const list = { username: "ana", list_name: "Frizeri Osijek", whole_list: true, lead_count: 95 }
    const some = { username: "ana", list_name: "Leads from ana", whole_list: false, lead_count: 5 }
    expect(say("transfer_received", list)).toEqual(["ana sent you Frizeri Osijek", "95 leads"])
    expect(say("transfer_received", some)).toEqual(["ana sent you 5 leads", null])
    expect(say("transfer_received", { ...some, lead_count: 1 })[0]).toBe("ana sent you 1 lead")
    expect(say("transfer_accepted", list)).toEqual(["ana accepted Frizeri Osijek", null])
    expect(say("transfer_declined", some)).toEqual(["ana declined 5 leads", null])
  })

  it("a new lead in the queue", () => {
    const lead = { company: "Salon Ana", username: "ana" }
    expect(say("queue_new", { ...lead, status: "demo_awaiting", agreed_price: null })).toEqual([
      "Salon Ana wants a demo",
      "From ana",
    ])
    expect(say("queue_new", { ...lead, status: "pending_payment", agreed_price: 750 })).toEqual([
      "Salon Ana agreed to buy",
      "From ana · 750,00 €",
    ])
  })

  it("gives a plain text for data it can't read, and for unknown types", () => {
    for (const type of Constants.public.Enums.notification_type) {
      for (const data of [null, "text", 5, [], {}, { company: 5, amount: "5", username: null }]) {
        expect(say(type, data)).toEqual(FALLBACK)
      }
    }
    expect(say("from_the_future" as NotificationType, { company: "Salon Ana" })).toEqual(FALLBACK)
  })
})
