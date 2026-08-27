import { NextResponse } from "next/server"
import { z } from "zod"

import { runCollection } from "@/features/public-data/run-collection"
import { requireApiRole } from "@/lib/api/require-role"
import { createServiceRoleClient } from "@/lib/supabase/server"

/**
 * 관리자가 수동으로 수집을 돌린다.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §17.1
 *
 * 정기 실행은 /api/cron/collect가 담당한다. 이 엔드포인트는 즉시 확인용이다.
 */
export const dynamic = "force-dynamic"
export const maxDuration = 300

const requestSchema = z.object({
  sourceCode: z.string().min(1),
  maxAgeDays: z.number().int().min(1).max(3650).nullable().optional(),
  regions: z
    .array(z.object({ sidoCode: z.string().min(1), sigunguCode: z.string().min(1).optional() }))
    .optional(),
})

export async function POST(request: Request) {
  const auth = await requireApiRole(["ADMIN"])
  if (!auth.ok) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = requestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 })
  }

  // 수집은 RLS를 우회해야 한다(authenticated에게는 쓰기 정책이 없다).
  const supabase = createServiceRoleClient()

  const result = await runCollection({
    supabase,
    workspaceId: auth.context.workspace.workspaceId,
    sourceCode: parsed.data.sourceCode,
    regions: parsed.data.regions,
    maxAgeDays: parsed.data.maxAgeDays,
  })

  if (result.error) {
    return NextResponse.json(result, { status: 400 })
  }

  return NextResponse.json(result)
}
