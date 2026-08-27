import { NextResponse } from "next/server"
import { z } from "zod"

import { geocodeBusiness } from "@/features/geocoding/geocode-business"
import { requireApiRole } from "@/lib/api/require-role"
import { createClient } from "@/lib/supabase/server"

const requestSchema = z.object({ businessId: z.string().uuid() })

/**
 * PRODUCT_SPEC.md 7.3: 관리자 화면에서 주소를 수정한 뒤 좌표를 재변환할 수 있어야 한다.
 * 신규 업체 저장 시 자동 지오코딩은 imports batches 라우트에서 이뤄지고, 이 엔드포인트는
 * 그 결과가 실패했거나 주소를 고친 뒤의 수동 재시도용이다.
 */
export async function POST(request: Request) {
  const auth = await requireApiRole(["ADMIN"])
  if (!auth.ok) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = requestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 })
  }

  const supabase = await createClient()
  const { workspaceId } = auth.context.workspace

  const { data: business } = await supabase
    .from("businesses")
    .select("id, address_normalized")
    .eq("id", parsed.data.businessId)
    .eq("workspace_id", workspaceId)
    .maybeSingle()

  if (!business) {
    return NextResponse.json({ error: "업체를 찾을 수 없습니다." }, { status: 404 })
  }

  const outcome = await geocodeBusiness({
    supabase,
    businessId: business.id,
    addressNormalized: business.address_normalized,
  })

  return NextResponse.json(outcome)
}
