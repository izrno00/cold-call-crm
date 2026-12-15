import type { EmailOtpType } from "@supabase/supabase-js"

/**
 * Supabase auth email links (see supabase/templates) land on /auth/confirm
 * with `?token_hash=…&type=…`. The page only shows a Continue button; the
 * token is used when it's pressed, so a mail scanner that opens the link
 * can't use it up. The destination is fixed per type, so the link carries
 * no redirect target that could be tampered with.
 */
export const EMAIL_LINK_DESTINATION = {
  invite: "/onboarding",
  recovery: "/reset-password",
  email_change: "/settings?toast=email_updated",
} as const satisfies Partial<Record<EmailOtpType, string>>

export type EmailLinkType = keyof typeof EMAIL_LINK_DESTINATION

export const EMAIL_LINK_TYPES = Object.keys(EMAIL_LINK_DESTINATION) as [
  EmailLinkType,
  ...EmailLinkType[],
]

export function isEmailLinkType(value: unknown): value is EmailLinkType {
  return typeof value === "string" && Object.hasOwn(EMAIL_LINK_DESTINATION, value)
}

export const EMAIL_LINK_COPY: Record<
  EmailLinkType,
  { title: string; description: string }
> = {
  invite: {
    title: "Join CallScan",
    description: "Continue to choose your password and username.",
  },
  recovery: {
    title: "Reset your password",
    description: "Continue to choose a new password.",
  },
  email_change: {
    title: "Confirm your new email",
    description: "Continue to use this address for CallScan from now on.",
  },
}

/**
 * Where an expired, used or malformed link goes. Signed-in users would be
 * bounced off /login by the proxy, so they're told on the dashboard instead.
 */
export function linkInvalidPath(signedIn: boolean): string {
  return signedIn ? "/dashboard?toast=link_invalid" : "/login?error=link_invalid"
}
