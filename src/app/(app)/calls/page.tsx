import { redirect } from "next/navigation"

import { CallFocusMode, type CallQueueItem } from "@/features/calls/call-focus-mode"
import { requireCurrentUser } from "@/features/auth/session"
import { createClient } from "@/lib/supabase/server"
import type { RecommendationReason } from "@/types/domain"

const QUEUE_STATUSES = ["NEW", "CALL_QUEUED", "CALLING", "HOLD"] as const

export default async function CallsPage() {
  const currentUser = await requireCurrentUser()

  // PRODUCT_SPEC.md 4.1: 콜관리는 ADMIN·CALLER만 접근한다.
  if (!currentUser.workspace.roles.some((r) => r === "ADMIN" || r === "CALLER")) {
    redirect("/dashboard")
  }

  const supabase = await createClient()

  const { data } = await supabase
    .from("businesses")
    .select(
      "id, business_name, industry_name, address_raw, phone_raw, phone_normalized, opened_at, score, grade, recommendation_reasons"
    )
    .eq("workspace_id", currentUser.workspace.workspaceId)
    .eq("do_not_call", false)
    .is("deleted_at", null)
    .neq("grade", "EXCLUDED")
    .not("phone_normalized", "is", null)
    .in("lead_status", QUEUE_STATUSES)
    .or("province.in.(인천),and(province.eq.경기,city.eq.부천시)")
    .order("score", { ascending: false })
    .limit(50)

  const queue: CallQueueItem[] = (data ?? []).map((row) => ({
    id: row.id,
    businessName: row.business_name,
    industryName: row.industry_name,
    addressRaw: row.address_raw,
    phoneRaw: row.phone_raw,
    phoneNormalized: row.phone_normalized,
    openedAt: row.opened_at,
    score: row.score,
    grade: row.grade,
    reasons: (row.recommendation_reasons as unknown as RecommendationReason[] | null) ?? [],
  }))

  return (
    <div className="grid gap-4 p-4 md:p-6">
      <CallFocusMode queue={queue} />
    </div>
  )
}
