"use server"

/**
 * 방문결과 저장.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md §13.4
 *
 * §13.4: "도착 후 최대 두 번의 터치로 저장한다."
 * 그래서 결과 하나만 있어도 저장되고, 나머지(메모·다음 연락일·적합도)는 전부 선택이다.
 *
 * V1 PRODUCT_SPEC.md 5장: 활동 기록과 리드 상태는 분리한다.
 * activities에는 항상 남기고, 리드 상태는 `effectOf`가 허용할 때만 바꾼다.
 */

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { getCurrentUserContext } from "@/features/auth/session"
import { createClient } from "@/lib/supabase/server"
import type { Database } from "@/types/supabase"

type BusinessUpdate = Database["public"]["Tables"]["businesses"]["Update"]

import { effectOf, fitFromRating, OUTCOME_LABEL, type VisitOutcome } from "./visit-outcome"

const schema = z.object({
  businessId: z.string().uuid(),
  outcome: z.enum([
    "INTERESTED",
    "QUOTE_REQUESTED",
    "REVISIT_REQUIRED",
    "ABSENT",
    "REJECTED",
    "CLOSED_CONFIRMED",
    "ADDRESS_ERROR",
    "DO_NOT_VISIT",
  ]),
  memo: z.string().max(2000).optional(),
  nextActionAt: z.string().optional(),
  rating: z.number().int().min(1).max(5).optional(),
  /** 동선에서 왔으면 해당 방문지를 완료 처리한다. */
  routeStopId: z.string().uuid().optional(),
})

export type RecordVisitInput = z.infer<typeof schema>

export type RecordVisitResult =
  | { ok: true; leadStatusChanged: boolean }
  | { ok: false; error: string }

export async function recordVisitResult(input: RecordVisitInput): Promise<RecordVisitResult> {
  const parsed = schema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "입력값이 올바르지 않습니다." }

  const user = await getCurrentUserContext()
  if (!user) return { ok: false, error: "로그인이 필요합니다." }

  const supabase = await createClient()
  const { workspaceId } = user.workspace
  const data = parsed.data
  const effect = effectOf(data.outcome as VisitOutcome)

  const { data: business } = await supabase
    .from("businesses")
    .select("id, lead_status")
    .eq("id", data.businessId)
    .eq("workspace_id", workspaceId)
    .is("deleted_at", null)
    .maybeSingle()

  if (!business) return { ok: false, error: "업체를 찾을 수 없습니다." }

  const now = new Date().toISOString()

  // ── 활동 이력은 결과와 무관하게 항상 남긴다. 이게 있어야 "언제 가봤는지"를 안다.
  const { error: activityError } = await supabase.from("activities").insert({
    workspace_id: workspaceId,
    business_id: data.businessId,
    activity_type: "VISIT",
    actor_id: user.userId,
    title: `방문 · ${OUTCOME_LABEL[data.outcome as VisitOutcome]}`,
    content: data.memo?.trim() || null,
    from_status: business.lead_status,
    to_status: effect.leadStatus,
    visit_outcome: data.outcome,
    occurred_at: now,
    metadata: data.rating ? { fieldRating: data.rating } : {},
  })

  if (activityError) return { ok: false, error: "방문 기록 저장에 실패했습니다." }

  // ── 업체 갱신. 상태를 바꾸지 않는 결과(부재·주소오류)는 lead_status를 건드리지 않는다.
  const patch: BusinessUpdate = { last_contacted_at: now }

  if (effect.leadStatus) patch.lead_status = effect.leadStatus
  if (data.nextActionAt) patch.next_action_at = data.nextActionAt

  if (effect.setDoNotCall) {
    patch.do_not_call = true
    patch.do_not_call_at = now
  }

  if (effect.setExcluded) {
    patch.excluded = true
    patch.excluded_reason = effect.excludedReason
  }

  if (effect.flagAddressReview) {
    patch.manual_review_required = true
    patch.manual_review_reason = "현장에서 주소 오류가 확인되었습니다."
    // 좌표를 무효화해 잘못된 위치로 다시 동선을 짜지 않게 한다.
    patch.geocode_status = "FAILED"
    patch.latitude = null
    patch.longitude = null
  }

  const { error: updateError } = await supabase
    .from("businesses")
    .update(patch)
    .eq("id", data.businessId)
    .eq("workspace_id", workspaceId)

  if (updateError) return { ok: false, error: "업체 정보 갱신에 실패했습니다." }

  // ── §16.15 현장 적합도. 같은 사람의 이전 평가를 최신으로 덮어쓴다.
  if (data.rating) {
    await supabase.from("field_ratings").upsert(
      {
        workspace_id: workspaceId,
        business_id: data.businessId,
        user_id: user.userId,
        rating: data.rating,
        fit: fitFromRating(data.rating),
        memo: data.memo?.trim() || null,
      },
      { onConflict: "business_id,user_id" },
    )
  }

  // ── 동선에서 왔으면 해당 방문지를 완료로 표시한다.
  if (data.routeStopId) {
    await supabase
      .from("route_stops")
      .update({
        status: data.outcome === "ABSENT" ? "SKIPPED" : "COMPLETED",
        actual_departure_at: now,
        skip_reason: data.outcome === "ABSENT" ? "부재" : null,
      })
      .eq("id", data.routeStopId)
      .eq("workspace_id", workspaceId)
  }

  revalidatePath("/today")
  revalidatePath("/appointments")
  revalidatePath(`/businesses/${data.businessId}`)

  return { ok: true, leadStatusChanged: effect.leadStatus !== null }
}
