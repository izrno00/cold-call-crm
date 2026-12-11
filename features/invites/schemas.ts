import { z } from "zod"

import { emailSchema } from "@/features/auth/schemas"

export const inviteSchema = z.object({ email: emailSchema })
export type InviteInput = z.infer<typeof inviteSchema>

/** Invite links (Supabase "Email OTP expiration") last 24 hours. */
export const INVITE_LINK_HOURS = 24
