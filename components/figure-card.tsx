import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"

/** One figure with its name, for the row of totals at the top of a page. */
export function FigureCard({
  title,
  children,
  className,
}: {
  title: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <Card size="sm" className={cn("gap-1", className)}>
      <CardHeader>
        <CardTitle className="text-sm text-muted-foreground">{title}</CardTitle>
      </CardHeader>
      <CardContent className="text-xl font-semibold tracking-tight tabular-nums sm:text-2xl">
        {children}
      </CardContent>
    </Card>
  )
}
