import "server-only"

import type { Tables } from "@/lib/supabase/database.types"
import { createClient } from "@/lib/supabase/server"

export type InviteRow = Pick<
  Tables<"invites">,
  "id" | "email" | "status" | "last_sent_at" | "accepted_at" | "revoked_at"
>

/** All invites, pending first (enum order), newest first. RLS: admin only. */
export async function listInvites(): Promise<InviteRow[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("invites")
    .select("id, email, status, last_sent_at, accepted_at, revoked_at")
    .order("status")
    .order("last_sent_at", { ascending: false })
  if (error) throw new Error(`listInvites: ${error.message}`)
  return data
}
