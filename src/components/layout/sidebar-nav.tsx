"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

import { cn } from "@/lib/utils"
import { desktopNavItems } from "@/components/layout/nav-items"
import { useCurrentUser } from "@/features/auth/workspace-context"

export function SidebarNav() {
  const pathname = usePathname()
  const { workspace } = useCurrentUser()

  const visibleItems = desktopNavItems.filter(
    (item) => !item.roles || item.roles.some((role) => workspace.roles.includes(role))
  )

  return (
    <nav aria-label="주 메뉴" className="flex flex-col gap-1 p-3">
      {visibleItems.map((item) => {
        const basePath = item.href.split("?")[0]
        const isActive = pathname === basePath || pathname.startsWith(`${basePath}/`)
        const Icon = item.icon

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              isActive
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span>{item.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
