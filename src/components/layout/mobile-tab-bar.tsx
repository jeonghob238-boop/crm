"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

import { cn } from "@/lib/utils"
import { mobileTabItems } from "@/components/layout/nav-items"
import { useCurrentUser } from "@/features/auth/workspace-context"

export function MobileTabBar() {
  const pathname = usePathname()
  const { workspace } = useCurrentUser()

  const visibleItems = mobileTabItems.filter(
    (item) => !item.roles || item.roles.some((role) => workspace.roles.includes(role))
  )

  return (
    <nav
      aria-label="하단 메뉴"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${visibleItems.length}, minmax(0, 1fr))` }}>
        {visibleItems.map((item) => {
          const basePath = item.href.split("?")[0]
          const isActive = pathname === basePath || pathname.startsWith(`${basePath}/`)
          const Icon = item.icon

          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex min-h-[44px] flex-col items-center justify-center gap-0.5 py-2 text-xs font-medium",
                  isActive ? "text-primary" : "text-muted-foreground"
                )}
              >
                <Icon className="size-5" aria-hidden="true" />
                {item.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
