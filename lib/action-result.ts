/** Return type of Server Actions: expected errors are returned, not thrown. */
export type ActionResult<T = undefined> =
  | (T extends undefined ? { ok: true; data?: undefined } : { ok: true; data: T })
  | {
      ok: false
      error: string
      /** Form field the error belongs to; otherwise it's shown for the form. */
      field?: string
    }
