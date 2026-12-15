import type { SupabaseClient } from "@supabase/supabase-js"

import type { LinkedNotification } from "@/lib/notifications/target"
import type { Database } from "@/lib/supabase/database.types"

/** The bell starts with this many, and "Show more" adds as many again. */
export const NOTIFICATIONS_STEP = 20

const NOTIFICATION_SELECT =
  "id, type, data, read_at, created_at, lead:leads(id, list_id), transfer:transfers(source_list_id)"

export type NotificationItem = LinkedNotification & {
  id: string
  read_at: string | null
  created_at: string
}

export type NotificationFeed = {
  /** All unread ones, also those that aren't loaded. */
  unread: number
  /** The latest ones, newest first. */
  items: NotificationItem[]
  hasMore: boolean
}

/**
 * The user's latest notifications. The server loads the first ones with the page
 * and the browser reloads them, both with their own client, as the user (RLS).
 */
export async function loadNotifications(
  supabase: SupabaseClient<Database>,
  userId: string,
  limit: number,
): Promise<NotificationFeed> {
  const [latest, unread] = await Promise.all([
    supabase
      .from("notifications")
      .select(NOTIFICATION_SELECT)
      .eq("user_id", userId)
      // Filters the embedded lead, not the notifications: a lead that was sent on
      // is null. RLS alone won't do, the admin can read callers' leads.
      .eq("lead.owner_id", userId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit + 1),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .is("read_at", null),
  ])
  const error = latest.error ?? unread.error
  if (error) throw new Error(`loadNotifications: ${error.message}`)
  return {
    unread: unread.count ?? 0,
    items: (latest.data ?? []).slice(0, limit),
    hasMore: (latest.data ?? []).length > limit,
  }
}
