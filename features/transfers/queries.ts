import "server-only"

import { createClient } from "@/lib/supabase/server"
import type { Enums } from "@/lib/supabase/database.types"
import type { Receiver, StatusCounts } from "@/lib/transfers/summary"

import { statusCountsSchema } from "./schemas"

/** Everyone `userId` can send leads to: active, onboarded, and not themselves. */
export async function listReceivers(userId: string): Promise<Receiver[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("profiles")
    .select("id, username, role")
    .eq("is_active", true)
    .not("username", "is", null)
    .neq("id", userId)
    .order("username")
  if (error) throw new Error(`listReceivers: ${error.message}`)
  return data.flatMap(({ id, username, role }) =>
    username ? [{ id, username, isAdmin: role === "admin" }] : [],
  )
}

/** The pending transfer of a whole list: who gets it, and how many leads. */
export type ListSending = { transferId: string; to: string | null; leadCount: number }

/**
 * The user's lists that are being sent as a whole, with their transfer.
 * `from_user` is filtered here: the admin can read some of the callers' transfers.
 */
export async function listSendingLists(
  userId: string,
  listId?: string,
): Promise<ReadonlyMap<string, ListSending>> {
  const supabase = await createClient()
  let query = supabase
    .from("transfers")
    .select("id, source_list_id, lead_count, recipient:profiles!transfers_to_user_fkey(username)")
    .eq("from_user", userId)
    .eq("status", "pending")
  query = listId ? query.eq("source_list_id", listId) : query.not("source_list_id", "is", null)
  const { data, error } = await query.order("created_at")
  if (error) throw new Error(`listSendingLists: ${error.message}`)
  return new Map(
    data.flatMap(({ id, source_list_id, lead_count, recipient }) =>
      source_list_id
        ? [[source_list_id, { transferId: id, to: recipient.username, leadCount: lead_count }] as const]
        : [],
    ),
  )
}

/** A transfer that waits for an answer, as the sender or the receiver sees it. */
export type PendingTransfer = {
  id: string
  /** The other person: the sender of an incoming one, the receiver of an outgoing one. */
  username: string
  /** The name of the list the receiver gets. */
  listName: string
  /** A whole list was sent, not selected leads or one lead. */
  wholeList: boolean
  leadCount: number
  statusCounts: StatusCounts
  note: string | null
  createdAt: string
}

export type PendingTransfers = { incoming: PendingTransfer[]; outgoing: PendingTransfer[] }

/**
 * What waits for the user's answer, and what they sent that waits for someone
 * else's, newest first. Both sides are filtered by user: the admin can read
 * some of the callers' transfers too.
 */
export async function listPendingTransfers(userId: string): Promise<PendingTransfers> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("transfers")
    .select(
      "id, from_user, list_name, source_list_id, lead_count, status_counts, note, created_at, sender:profiles!transfers_from_user_fkey(username), recipient:profiles!transfers_to_user_fkey(username)",
    )
    .eq("status", "pending")
    .or(`from_user.eq.${userId},to_user.eq.${userId}`)
    .order("created_at", { ascending: false })
    .order("id")
  if (error) throw new Error(`listPendingTransfers: ${error.message}`)

  const pending: PendingTransfers = { incoming: [], outgoing: [] }
  for (const row of data) {
    const isMine = row.from_user === userId
    pending[isMine ? "outgoing" : "incoming"].push({
      id: row.id,
      username: (isMine ? row.recipient : row.sender).username ?? "Someone",
      listName: row.list_name,
      wholeList: row.source_list_id !== null,
      leadCount: row.lead_count,
      statusCounts: statusCountsSchema.parse(row.status_counts),
      note: row.note,
      createdAt: row.created_at,
    })
  }
  return pending
}

/** How one of the user's transfers stands, and who is on the other side; null if it's gone. */
export async function getTransferState(
  id: string,
  userId: string,
): Promise<{ status: Enums<"transfer_status">; username: string } | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("transfers")
    .select(
      "status, from_user, sender:profiles!transfers_from_user_fkey(username), recipient:profiles!transfers_to_user_fkey(username)",
    )
    .eq("id", id)
    .or(`from_user.eq.${userId},to_user.eq.${userId}`)
    .maybeSingle()
  if (error) throw new Error(`getTransferState: ${error.message}`)
  if (!data) return null
  const other = data.from_user === userId ? data.recipient : data.sender
  return { status: data.status, username: other.username ?? "Someone" }
}
