"use client"

import { RiLogoutBoxRLine } from "@remixicon/react"
import { useTransition } from "react"

import { Button } from "@/components/ui/button"
import { signOut } from "@/features/auth/actions"

export function LogoutButton() {
  const [pending, startTransition] = useTransition()

  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() => startTransition(() => signOut())}
    >
      <RiLogoutBoxRLine aria-hidden data-icon="inline-start" />
      {pending ? "Logging out…" : "Log out"}
    </Button>
  )
}
