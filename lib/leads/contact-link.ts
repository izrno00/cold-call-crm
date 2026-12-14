import { normalizePhone } from "../phone"
import type { DemoChannel } from "../status"
import { socialNetworkOf } from "../website/classify"
import { cleanUrl } from "../website/normalize"
import { cleanContactField } from "./form"

/**
 * Where a demo contact opens: a new email, a WhatsApp chat, or the Facebook or
 * Instagram page. The contact is typed by hand, so null when it isn't something
 * that can be opened (a name, say). `country` is the lead's, for a phone number
 * without a country code.
 */
export function demoContactHref(
  channel: DemoChannel,
  contact: string,
  country: string | null,
): string | null {
  switch (channel) {
    case "email": {
      const email = cleanContactField("email", contact)
      return email.ok && email.value ? `mailto:${email.value}` : null
    }
    case "whatsapp": {
      const phone = normalizePhone(contact, country)
      return phone && `https://wa.me/${phone.slice(1)}`
    }
    case "facebook":
    case "instagram": {
      const url = cleanUrl(contact)
      return url && socialNetworkOf(url) === channel ? url : null
    }
  }
}
