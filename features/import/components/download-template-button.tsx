"use client"

import { RiFileDownloadLine } from "@remixicon/react"

import { Button } from "@/components/ui/button"
import { blankTemplateCsv, TEMPLATE_FILE_NAME } from "@/lib/csv/template"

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
  function download() {
    const blob = new Blob([blankTemplateCsv()], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = TEMPLATE_FILE_NAME
    document.body.append(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  return (
    <Button type="button" variant={variant} size={size} onClick={download} className={className}>
      <RiFileDownloadLine aria-hidden data-icon="inline-start" />
      {label}
    </Button>
  )
}
