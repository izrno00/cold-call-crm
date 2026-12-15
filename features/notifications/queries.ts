import "server-only"

import { createClient } from "@/lib/supabase/server"

import { loadNotifications, NOTIFICATIONS_STEP, type NotificationFeed } from "./select"

/**
 * What the bell starts with, or null when it couldn't be loaded. The bell is on
 * every page, so it must never take a page down with it.
 */
export async function getNotifications(userId: string): Promise<NotificationFeed | null> {
  try {
    return await loadNotifications(await createClient(), userId, NOTIFICATIONS_STEP)
  } catch (error) {
    console.error("[getNotifications]", error)
    return null
  }
}
