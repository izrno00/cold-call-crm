import { cva } from "class-variance-authority"

import { Badge } from "@/components/ui/badge"
import { WEBSITE_KIND_LABEL, type WebsiteKind } from "@/lib/status"
import { cn } from "@/lib/utils"

// Colours come from the --site-* tokens in app/globals.css (PRD §7.4).
const websiteBadgeVariants = cva("border", {
  variants: {
    kind: {
      web: "border-site-web/30 bg-site-web/15 text-site-web",
      social: "border-site-social/30 bg-site-social/15 text-site-social",
      booking: "border-site-booking/30 bg-site-booking/15 text-site-booking",
      none: "border-dashed border-site-none/40 bg-transparent text-site-none",
    } satisfies Record<WebsiteKind, string>,
  },
})

export function WebsiteBadge({
  kind,
  className,
}: {
  kind: WebsiteKind
  className?: string
}) {
  return (
    <Badge
      variant="outline"
      className={cn(websiteBadgeVariants({ kind }), className)}
    >
      {WEBSITE_KIND_LABEL[kind]}
    </Badge>
  )
}
