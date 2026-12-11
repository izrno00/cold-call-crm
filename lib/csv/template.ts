import { TEMPLATE_COLUMNS } from "./columns"
import { toCsv } from "./write"

export const TEMPLATE_FILE_NAME = "callscan-template.csv"

/** The blank import template: the header row only. */
export function blankTemplateCsv(): string {
  return toCsv(TEMPLATE_COLUMNS, [])
}
