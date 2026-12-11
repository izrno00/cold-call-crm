import { WebsiteBadge } from "@/components/website-badge"
import type { WebsiteKind } from "@/lib/status"

type Props = {
  websiteKind: WebsiteKind
  websiteUrl: string | null
  bookingUrl: string | null
}

function BadgeLink({
  kind,
  href,
}: {
  kind: WebsiteKind
  href: string | null
}) {
  if (!href) return <WebsiteBadge kind={kind} />
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="rounded-4xl outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
    >
      <WebsiteBadge kind={kind} className="hover:brightness-125" />
    </a>
  )
}

/**
 * A lead's website badges (PRD §7.4): the kind badge, plus a Booking badge
 * when there is a booking link and the kind isn't already Booking. Each
 * badge links to its page; the URL itself isn't shown. "No website" has no
 * link, since its URL (if any) is a directory page.
 */
export function LeadWebsiteBadges({
  websiteKind,
  websiteUrl,
  bookingUrl,
}: Props) {
  const mainHref =
    websiteKind === "booking"
      ? (bookingUrl ?? websiteUrl)
      : websiteKind === "none"
        ? null
        : websiteUrl
  return (
    <div className="flex flex-wrap items-center gap-1">
      <BadgeLink kind={websiteKind} href={mainHref} />
      {bookingUrl && websiteKind !== "booking" && (
        <BadgeLink kind="booking" href={bookingUrl} />
      )}
    </div>
  )
}
