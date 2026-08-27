import { NextResponse } from "next/server"

import { diagnoseAllConnectors } from "@/features/public-data/diagnostics"
import { requireApiRole } from "@/lib/api/require-role"

/**
 * 공공데이터 연결진단.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §5.5
 *
 * 관리자 전용이다. 응답에 키, 요청 쿼리 전체, 원본 인증 오류 본문을 담지 않는다.
 * 실제 외부 API를 호출하므로 캐시하지 않는다.
 */
export const dynamic = "force-dynamic"

export async function GET() {
  const auth = await requireApiRole(["ADMIN"])
  if (!auth.ok) return auth.response

  const sources = await diagnoseAllConnectors()

  return NextResponse.json(
    { sources },
    { headers: { "cache-control": "no-store" } },
  )
}
