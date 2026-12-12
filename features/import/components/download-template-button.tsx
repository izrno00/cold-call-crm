"use client"

import { RiFileDownloadLine } from "@remixicon/react"

import { Button } from "@/components/ui/button"
import { blankTemplateCsv, TEMPLATE_FILE_NAME } from "@/lib/csv/template"
import { downloadCsv } from "@/lib/download"

/** Saves the blank import template (header row only) as a CSV file. */
export function DownloadTemplateButton({
  variant = "outline",
  size = "default",
  label = "Download template",
  className,
}: {
  variant?: "outline" | "ghost" | "link"
  size?: "default" | "sm"
  label?: string
  className?: string
}) {
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      onClick={() => downloadCsv(blankTemplateCsv(), TEMPLATE_FILE_NAME)}
      className={className}
    >
      <RiFileDownloadLine aria-hidden data-icon="inline-start" />
      {label}
    </Button>
  )
}
