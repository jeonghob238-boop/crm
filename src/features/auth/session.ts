import { redirect } from "next/navigation"

import { createClient } from "@/lib/supabase/server"
import type { UserRole } from "@/types/domain"

export interface WorkspaceMembership {
  workspaceId: string
  workspaceName: string
  roles: UserRole[]
}

export interface CurrentUserContext {
  userId: string
  email: string | null
  displayName: string
  /** MVP는 사용자당 워크스페이스 1개를 가정한다(PRODUCT_SPEC.md 1.3의 소규모 팀 전제). */
  workspace: WorkspaceMembership
}

/**
 * 로그인 사용자와 소속 워크스페이스·역할을 조회한다. 세션이 없거나 아직 어떤
 * 워크스페이스에도 속하지 않으면 null을 반환한다(리다이렉트하지 않음 — Route Handler처럼
 * JSON 응답을 내려야 하는 곳에서 사용). 페이지에서는 대신 requireCurrentUser를 쓴다.
 */
export async function getCurrentUserContext(): Promise<CurrentUserContext | null> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) return null

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", user.id)
    .single()

  const { data: memberships } = await supabase
    .from("workspace_members")
    .select("workspace_id, role, workspaces(name)")
    .eq("user_id", user.id)

  if (!memberships || memberships.length === 0) return null

  const first = memberships[0]
  const roles = Array.from(
    new Set(
      memberships
        .filter((m) => m.workspace_id === first.workspace_id)
        .map((m) => m.role as UserRole)
    )
  )

  return {
    userId: user.id,
    email: user.email ?? null,
    displayName: profile?.display_name ?? user.email ?? "사용자",
    workspace: {
      workspaceId: first.workspace_id,
      workspaceName: first.workspaces?.name ?? "워크스페이스",
      roles,
    },
  }
}

/**
 * 서버 컴포넌트에서 사용한다. 세션이 없거나 워크스페이스가 없으면
 * /login 또는 /signup으로 보낸다. middleware가 1차로 막지만 방어적으로 다시 확인한다.
 */
export async function requireCurrentUser(): Promise<CurrentUserContext> {
  const context = await getCurrentUserContext()

  if (!context) {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    redirect(user ? "/signup" : "/login")
  }

  return context
}
