const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Europe/Zagreb",
})

/** "11 Dec 2026". Europe/Zagreb for now, like the invites page. */
export function formatDate(iso: string) {
  return dateFormat.format(new Date(iso))
}

export function leadCountLabel(count: number) {
  return `${count} ${count === 1 ? "lead" : "leads"}`
}
