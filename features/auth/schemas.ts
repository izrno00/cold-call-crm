import { z } from "zod"

import { EMAIL_LINK_TYPES } from "@/lib/email-link"
import { USERNAME_HINT, USERNAME_PATTERN } from "@/lib/username"

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email"))

/** Supabase minimum is set to 8 in the dashboard; 72 is the bcrypt limit. */
export const passwordSchema = z
  .string()
  .min(8, "At least 8 characters")
  .max(72, "At most 72 characters")

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(USERNAME_PATTERN, USERNAME_HINT)

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password"),
})
export type LoginInput = z.infer<typeof loginSchema>

export const forgotPasswordSchema = z.object({ email: emailSchema })
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>

const passwordsMatch = (v: { password: string; confirm: string }) =>
  v.password === v.confirm
const mismatch = { message: "Passwords don't match", path: ["confirm"] }

export const newPasswordSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine(passwordsMatch, mismatch)
export type NewPasswordInput = z.infer<typeof newPasswordSchema>

export const onboardingSchema = z
  .object({
    username: usernameSchema,
    password: passwordSchema,
    confirm: z.string(),
  })
  .refine(passwordsMatch, mismatch)
export type OnboardingInput = z.infer<typeof onboardingSchema>

/** The hidden fields of the Continue form on /auth/confirm. */
export const emailLinkSchema = z.object({
  tokenHash: z.string().min(1).max(256),
  type: z.enum(EMAIL_LINK_TYPES),
})
