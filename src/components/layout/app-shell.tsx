import type { ReactNode } from "react"

import { SidebarNav } from "@/components/layout/sidebar-nav"
import { MobileTabBar } from "@/components/layout/mobile-tab-bar"
import { UserMenu } from "@/components/layout/user-menu"
import { SyncFlusher } from "@/features/offline/sync-flusher"

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-full">
      <SyncFlusher />
      <aside className="hidden w-60 shrink-0 border-r md:flex md:flex-col">
        <div className="flex h-14 items-center border-b px-4 text-sm font-semibold">
          엘베타깃 CRM
        </div>
        <SidebarNav />
      </aside>

      <div className="flex min-h-full flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b px-4 md:px-6">
          <span className="text-sm font-semibold md:hidden">엘베타깃 CRM</span>
          <div className="ml-auto">
            <UserMenu />
          </div>
        </header>

        <main className="flex-1 pb-16 md:pb-0">{children}</main>
      </div>

      <MobileTabBar />
    </div>
  )
}
