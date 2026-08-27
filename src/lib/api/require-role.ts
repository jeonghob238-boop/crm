import { NextResponse } from "next/server"

import { getCurrentUserContext, type CurrentUserContext } from "@/features/auth/session"
import type { UserRole } from "@/types/domain"

export type ApiAuthResult =
  | { ok: true; context: CurrentUserContext }
  | { ok: false; response: NextResponse }

/**
 * Route Handler에서 로그인·역할을 확인한다. RLS가 최종 보안경계지만,
 * API 레벨에서 먼저 걸러 의미 있는 401/403 응답을 준다(RLS 위반은 애매한 DB 오류로 보인다).
 */
export async function requireApiRole(roles: readonly UserRole[]): Promise<ApiAuthResult> {
  const context = await getCurrentUserContext()

  if (!context) {
    return { ok: false, response: NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 }) }
  }

  if (!roles.some((role) => context.workspace.roles.includes(role))) {
    return { ok: false, response: NextResponse.json({ error: "권한이 없습니다." }, { status: 403 }) }
  }

  return { ok: true, context }
}
