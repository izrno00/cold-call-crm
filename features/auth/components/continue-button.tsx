"use client"

import { useFormStatus } from "react-dom"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"

/** Submit button of the /auth/confirm form; the form also works without JS. */
export function ContinueButton() {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" size="lg" disabled={pending}>
      {pending && <Spinner data-icon="inline-start" />}
      {pending ? "Continuing…" : "Continue"}
    </Button>
  )
}
