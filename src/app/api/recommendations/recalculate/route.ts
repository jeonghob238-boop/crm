import { NextResponse } from "next/server"

import { runRecalculation } from "@/features/recommendation/recalculate"
import { requireApiRole } from "@/lib/api/require-role"
import { createClient } from "@/lib/supabase/server"

/**
 * PRODUCT_SPEC.md 8.7 "재평가" 작업: 추천규칙을 바꾼 뒤 기존 업체를 다시 채점한다.
 * manual_override=true인 업체는 관리자가 이미 확정한 판정이므로 건드리지 않는다.
 */
export async function POST() {
  const auth = await requireApiRole(["ADMIN"])
  if (!auth.ok) return auth.response

  const supabase = await createClient()
  const result = await runRecalculation(supabase, auth.context.workspace.workspaceId)

  return NextResponse.json(result)
}
