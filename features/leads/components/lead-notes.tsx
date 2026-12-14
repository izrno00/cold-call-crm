"use client"

import { useEffect, useId, useRef, useState } from "react"
import { toast } from "sonner"

import type { ActionResult } from "@/lib/action-result"
import { NoData } from "@/components/no-data"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { cleanNotes, NOTES_MAX } from "@/lib/leads/form"

/** Typing stops this long before the note is saved. */
const SAVE_DELAY_MS = 800

type Status = "idle" | "saving" | "saved" | "error"

/** The note as text, for a lead that can't be changed now. */
export function LeadNotesText({ notes }: { notes: string | null }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">Notes</h3>
      <p className="text-sm break-words whitespace-pre-wrap">{notes || <NoData />}</p>
    </div>
  )
}

/**
 * The lead's note: saved 800 ms after typing stops, when the field loses
 * focus, and when the panel closes (the page changes, the row collapses). A
 * failed save keeps the text and offers Retry. A note changed elsewhere (the
 * status pop-up) is taken over, unless there is unsaved text here.
 */
export function LeadNotes({
  leadId,
  notes,
  onSave,
}: {
  leadId: string
  notes: string | null
  onSave: (id: string, notes: string) => Promise<ActionResult<{ notes: string | null }>>
}) {
  const inputId = useId()
  const [text, setText] = useState(notes ?? "")
  const [status, setStatus] = useState<Status>("idle")

  const latest = useRef(text)
  const saved = useRef(text)
  const saving = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const mounted = useRef(false)
  const onSaveRef = useRef(onSave)

  useEffect(() => {
    onSaveRef.current = onSave
  })

  async function save() {
    clearTimeout(timer.current)
    // One save at a time; it saves again when it's done if the text moved on.
    if (saving.current || latest.current === saved.current) return
    const value = latest.current
    saving.current = true
    if (mounted.current) setStatus("saving")

    let error: string | null = null
    try {
      const result = await onSaveRef.current(leadId, value)
      if (!result.ok) error = result.error
    } catch {
      error = "Couldn't save the note."
    }
    saving.current = false

    if (error === null) saved.current = value
    if (mounted.current) {
      setStatus(error === null ? "saved" : "error")
    } else if (error !== null) {
      // The panel is gone, so it can't show the error.
      toast.error(`${error} Your last edit to the note was lost.`)
    }
    if (error === null && latest.current !== saved.current) void save()
  }

  useEffect(() => {
    if (saving.current || latest.current !== saved.current) return
    if (notes === cleanNotes(saved.current)) return
    saved.current = latest.current = notes ?? ""
    setText(saved.current)
  }, [notes])

  const flush = useRef(save)
  useEffect(() => {
    flush.current = save
  })

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      void flush.current()
    }
  }, [])

  function change(value: string) {
    setText(value)
    latest.current = value
    setStatus("idle")
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush.current(), SAVE_DELAY_MS)
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="text-sm font-medium">
          Notes
        </label>
        <div className="flex min-h-6 items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
          {status === "saving" && "Saving…"}
          {status === "saved" && "Saved"}
          {status === "error" && (
            <>
              <span className="text-destructive">Couldn&apos;t save.</span>
              <Button size="xs" variant="outline" onClick={() => void flush.current()}>
                Retry
              </Button>
            </>
          )}
        </div>
      </div>
      <Textarea
        id={inputId}
        value={text}
        maxLength={NOTES_MAX}
        rows={4}
        placeholder="Write a note about this lead"
        className="min-h-24 max-h-64"
        aria-invalid={status === "error"}
        onChange={(e) => change(e.target.value)}
        onBlur={() => void flush.current()}
      />
    </div>
  )
}
