"use client"

import { useRouter } from "next/navigation"
import { LogOut } from "lucide-react"

import { Button } from "@/components/ui/button"
import { createClient } from "@/lib/supabase/client"
import { useCurrentUser } from "@/features/auth/workspace-context"
import { clearOfflineCache } from "@/lib/offline/db"

export function UserMenu() {
  const router = useRouter()
  const { displayName, workspace } = useCurrentUser()

  async function handleSignOut() {
    const supabase = createClient()
    await supabase.auth.signOut()
    await clearOfflineCache()
    router.push("/login")
    router.refresh()
  }

  return (
    <div className="flex items-center gap-3">
      <div className="hidden text-right text-xs leading-tight text-muted-foreground sm:block">
        <div className="font-medium text-foreground">{displayName}</div>
        <div>{workspace.workspaceName}</div>
      </div>
      <Button variant="ghost" size="sm" onClick={handleSignOut} aria-label="로그아웃">
        <LogOut className="size-4" aria-hidden="true" />
        <span className="hidden sm:inline">로그아웃</span>
      </Button>
    </div>
  )
}
