import { NextResponse } from "next/server"

import { runCollection } from "@/features/public-data/run-collection"
import { PUBLIC_DATA_CONNECTORS } from "@/features/public-data/registry"
import { purgeExpiredRawEvents } from "@/features/public-data/retention"
import { createServiceRoleClient } from "@/lib/supabase/server"

/**
 * 정기 수집.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §7.1
 *
 * 기본 실행 매일 04:30 KST, 실패한 커넥터만 05:30 KST 재시도.
 * 스케줄은 vercel.json의 cron이 잡고, 이 라우트는 호출 1회를 처리한다.
 *
 * 인증: CRON_SECRET. 없으면 실행하지 않는다 — 이 엔드포인트는 외부 API를
 * 호출하므로 공개되면 일일 호출한도를 소진시키는 데 악용될 수 있다.
 */
export const dynamic = "force-dynamic"
export const maxDuration = 300

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET이 설정되지 않았습니다." }, { status: 503 })
  }

  // Vercel Cron은 Authorization: Bearer <CRON_SECRET>을 보낸다.
  const authorization = request.headers.get("authorization")
  if (authorization !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "권한이 없습니다." }, { status: 401 })
  }

  const supabase = createServiceRoleClient()

  // 모든 워크스페이스에 대해 돈다. 워크스페이스가 늘어도 cron 설정을 바꾸지 않아도 된다.
  const { data: workspaces } = await supabase.from("workspaces").select("id")

  const results = []
  for (const workspace of workspaces ?? []) {
    for (const connector of PUBLIC_DATA_CONNECTORS) {
      const result = await runCollection({
        supabase,
        workspaceId: workspace.id,
        sourceCode: connector.code,
      })
      results.push({
        workspaceId: workspace.id,
        sourceCode: connector.code,
        status: result.summary?.status ?? "FAILED",
        newCount: result.summary?.newCount ?? 0,
        updatedCount: result.summary?.updatedCount ?? 0,
        error: result.error,
      })
    }
  }

  // §7.5: 보존기간이 지난 원본 payload를 정리한다. 수집 실패와 무관하게 항상 돈다.
  let purgedCount = 0
  try {
    const purged = await purgeExpiredRawEvents(supabase)
    purgedCount = purged.deletedCount
  } catch {
    // 정리 실패가 수집 결과 보고를 막지 않게 한다. 다음 실행에서 다시 시도된다.
  }

  return NextResponse.json({ ranAt: new Date().toISOString(), purgedCount, results })
}
