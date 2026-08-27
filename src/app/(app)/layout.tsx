import type { ReactNode } from "react"

import { AppShell } from "@/components/layout/app-shell"
import { requireCurrentUser } from "@/features/auth/session"
import { WorkspaceProvider } from "@/features/auth/workspace-context"

export default async function AppLayout({ children }: { children: ReactNode }) {
  const currentUser = await requireCurrentUser()

  return (
    <WorkspaceProvider value={currentUser}>
      <AppShell>{children}</AppShell>
    </WorkspaceProvider>
  )
}
