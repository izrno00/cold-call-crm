import { RiPhoneFindLine } from "@remixicon/react"

import { cn } from "@/lib/utils"

/** CallScan wordmark: icon tile + name. */
export function Brand({
  className,
  showName = true,
}: {
  className?: string
  showName?: boolean
}) {
  return (
    <span className={cn("flex items-center gap-2 font-semibold", className)}>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
        <RiPhoneFindLine className="size-5" aria-hidden />
      </span>
      {showName && <span className="truncate text-base">CallScan</span>}
    </span>
  )
}
