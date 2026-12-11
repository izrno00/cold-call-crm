import { z } from "zod"

import { IMPORT_COLUMNS, type RawRow } from "@/lib/csv/columns"
import { MAX_ROWS } from "@/lib/csv/read"
import { listNameSchema } from "@/features/lists/schemas"

/** Longest raw cell accepted (working-hours JSON is the longest real one). */
export const RAW_VALUE_MAX = 4000
export const FILE_NAME_MAX = 255

const rawValue = z.string().max(RAW_VALUE_MAX).optional()

/** A row's template columns as read from the file; unknown keys are dropped. */
const rawRowSchema = z.object(
  Object.fromEntries(IMPORT_COLUMNS.map((c) => [c, rawValue]))
) as unknown as z.ZodType<RawRow>

export const importTargetSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("new"), name: listNameSchema.shape.name }),
  z.object({ mode: z.literal("existing"), listId: z.uuid() }),
])
export type ImportTarget = z.infer<typeof importTargetSchema>

export const importInputSchema = z.object({
  target: importTargetSchema,
  fileName: z.string().trim().min(1).max(FILE_NAME_MAX),
  rows: z
    .array(
      z.object({
        rowNumber: z.int().min(2).max(10_000_000),
        data: rawRowSchema,
        include: z.boolean(),
        override: z.boolean(),
      })
    )
    .min(1)
    .max(MAX_ROWS)
    .refine(
      (rows) => new Set(rows.map((r) => r.rowNumber)).size === rows.length,
      "Row numbers must be unique."
    ),
})
export type ImportInput = z.infer<typeof importInputSchema>

export const duplicateCheckSchema = z.object({
  placeIds: z.array(z.string().min(1).max(300)).max(MAX_ROWS),
  phones: z.array(z.string().min(1).max(50)).max(MAX_ROWS),
})
export type DuplicateCheckInput = z.infer<typeof duplicateCheckSchema>

/** Fields of the destination form (step 1 of the wizard). */
export const destinationSchema = z
  .object({
    mode: z.enum(["new", "existing"]),
    name: z.string(),
    listId: z.string(),
  })
  .superRefine((value, ctx) => {
    if (value.mode === "new") {
      const name = listNameSchema.shape.name.safeParse(value.name)
      if (!name.success) {
        ctx.addIssue({ code: "custom", path: ["name"], message: name.error.issues[0].message })
      }
    } else if (!value.listId) {
      ctx.addIssue({ code: "custom", path: ["listId"], message: "Choose a list." })
    }
  })
export type DestinationInput = z.infer<typeof destinationSchema>
