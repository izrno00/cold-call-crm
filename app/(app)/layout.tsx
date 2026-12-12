import { Suspense } from "react"

import { AppHeader } from "@/components/app-shell/app-header"
import { AppSidebar } from "@/components/app-shell/app-sidebar"
import { FlashToast } from "@/components/flash-toast"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"

// The shell itself is static and prerenders; only the user menu and the
// admin nav read the session, each behind its own <Suspense> boundary.
// Sidebar open/closed state isn't restored from its cookie, because reading
// cookies here would make the whole shell dynamic.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SidebarProvider>
      <AppSidebar />
      {/* min-w-0: a wide table scrolls in its own box, not the whole page. */}
      <SidebarInset className="min-w-0">
        <AppHeader />
        <div className="flex flex-1 flex-col gap-6 p-4 md:p-6">{children}</div>
        {/* ?toast= messages after redirects; reads search params. */}
        <Suspense>
          <FlashToast />
        </Suspense>
      </SidebarInset>
    </SidebarProvider>
  )
}
