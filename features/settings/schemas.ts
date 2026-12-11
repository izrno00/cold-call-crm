import { z } from "zod"

import {
  emailSchema,
  passwordSchema,
  usernameSchema,
} from "@/features/auth/schemas"
import { Constants } from "@/lib/supabase/database.types"

export const usernameFormSchema = z.object({ username: usernameSchema })
export type UsernameFormInput = z.infer<typeof usernameFormSchema>

export const emailFormSchema = z.object({ email: emailSchema })
export type EmailFormInput = z.infer<typeof emailFormSchema>

export const passwordFormSchema = z
  .object({
    current: z.string().min(1, "Enter your current password"),
    password: passwordSchema,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    message: "Passwords don't match",
    path: ["confirm"],
  })
export type PasswordFormInput = z.infer<typeof passwordFormSchema>

export const REPORT_LANGUAGES = [
  { value: "en", label: "English" },
  { value: "hr", label: "Croatian" },
] as const satisfies { value: (typeof Constants.public.Enums.report_language)[number]; label: string }[]

/** One preference at a time: each control saves on change. */
export const preferenceSchema = z.union([
  z.object({ timezone: z.string().min(1) }),
  z.object({ report_language: z.enum(Constants.public.Enums.report_language) }),
  z.object({ morning_email_enabled: z.boolean() }),
])
export type PreferenceInput = z.infer<typeof preferenceSchema>
