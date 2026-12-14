/**
 * A stored link or email address in a list of details. Anything but http(s) and
 * mailto is shown as plain text, and so is a value without a link (`href` null).
 */
export function DetailLink({ href, children }: { href: string | null; children?: React.ReactNode }) {
  const text = children ?? href
  if (!href || !/^(https?:\/\/|mailto:)/i.test(href)) return <span className="break-all">{text}</span>
  return (
    <a
      href={href}
      {...(/^mailto:/i.test(href) ? {} : { target: "_blank", rel: "noopener noreferrer" })}
      className="break-all underline underline-offset-4"
    >
      {text}
    </a>
  )
}
