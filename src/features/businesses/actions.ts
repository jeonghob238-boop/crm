"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { requireCurrentUser } from "@/features/auth/session"
import { createClient } from "@/lib/supabase/server"
import type { ActivityType, LeadStatus } from "@/types/domain"

export interface ActionResult {
  ok: boolean
  message: string
}

const LEAD_STATUSES = [
  "NEW",
  "CALL_QUEUED",
  "CALLING",
  "INTERESTED",
  "QUOTE_SENT",
  "VISIT_SCHEDULED",
  "NEGOTIATING",
  "WON",
  "HOLD",
  "LOST",
  "DO_NOT_CALL",
] as const

async function requireWorkspace() {
  const currentUser = await requireCurrentUser()
  return { supabase: await createClient(), currentUser }
}

/**
 * 업체 상태를 바꾸고 활동로그를 함께 남긴다(PRODUCT_SPEC.md 5장: 리드 상태와 활동로그는 분리하되
 * 상태가 바뀔 때는 항상 STATUS_CHANGE 활동을 남긴다). version으로 낙관적 동시수정을 감지한다.
 */
const changeStatusSchema = z.object({
  businessId: z.string().uuid(),
  toStatus: z.enum(LEAD_STATUSES),
  expectedVersion: z.number().int(),
  memo: z.string().max(2000).optional(),
  nextActionAt: z.string().datetime().nullable().optional(),
})

export async function changeLeadStatus(input: z.infer<typeof changeStatusSchema>): Promise<ActionResult> {
  const parsed = changeStatusSchema.parse(input)
  const { supabase, currentUser } = await requireWorkspace()

  const { data: business } = await supabase
    .from("businesses")
    .select("id, lead_status, workspace_id")
    .eq("id", parsed.businessId)
    .single()

  if (!business) return { ok: false, message: "업체를 찾을 수 없습니다." }

  const { error, data: updated } = await supabase
    .from("businesses")
    .update({
      lead_status: parsed.toStatus,
      next_action_at: parsed.nextActionAt ?? null,
      last_contacted_at: new Date().toISOString(),
    })
    .eq("id", parsed.businessId)
    .eq("version", parsed.expectedVersion)
    .select("id")

  if (error) return { ok: false, message: "상태 변경에 실패했습니다." }
  if (!updated || updated.length === 0) {
    return { ok: false, message: "다른 사용자가 방금 이 업체를 수정했습니다. 새로고침 후 다시 시도해 주세요." }
  }

  await supabase.from("activities").insert({
    workspace_id: business.workspace_id,
    business_id: parsed.businessId,
    activity_type: "STATUS_CHANGE",
    actor_id: currentUser.userId,
    title: "상태 변경",
    content: parsed.memo ?? null,
    from_status: business.lead_status,
    to_status: parsed.toStatus,
    occurred_at: new Date().toISOString(),
  })

  revalidatePath("/businesses")
  revalidatePath(`/businesses/${parsed.businessId}`)
  revalidatePath("/calls")
  revalidatePath("/dashboard")
  return { ok: true, message: "상태를 변경했습니다." }
}

const addMemoSchema = z.object({
  businessId: z.string().uuid(),
  content: z.string().min(1).max(2000),
})

export async function addMemo(input: z.infer<typeof addMemoSchema>): Promise<ActionResult> {
  const parsed = addMemoSchema.parse(input)
  const { supabase, currentUser } = await requireWorkspace()

  const { data: business } = await supabase
    .from("businesses")
    .select("workspace_id")
    .eq("id", parsed.businessId)
    .single()
  if (!business) return { ok: false, message: "업체를 찾을 수 없습니다." }

  const { error } = await supabase.from("activities").insert({
    workspace_id: business.workspace_id,
    business_id: parsed.businessId,
    activity_type: "MEMO",
    actor_id: currentUser.userId,
    title: "메모",
    content: parsed.content,
    occurred_at: new Date().toISOString(),
  })

  if (error) return { ok: false, message: "메모 저장에 실패했습니다." }
  revalidatePath(`/businesses/${parsed.businessId}`)
  return { ok: true, message: "메모를 저장했습니다." }
}

/** PRODUCT_SPEC.md 콜관리: 통화결과 버튼(부재/통화완료/관심/방문약속/재통화/보류/거절/수신거부). */
const CALL_OUTCOMES = ["MISSED", "CONNECTED", "INTERESTED", "CALLBACK", "HOLD", "REJECTED"] as const
export type CallOutcome = (typeof CALL_OUTCOMES)[number]

const OUTCOME_TO_STATUS: Record<CallOutcome, LeadStatus> = {
  MISSED: "CALLING",
  CONNECTED: "CALLING",
  INTERESTED: "INTERESTED",
  CALLBACK: "CALLING",
  HOLD: "HOLD",
  REJECTED: "LOST",
}

const OUTCOME_LABEL: Record<CallOutcome, string> = {
  MISSED: "부재",
  CONNECTED: "통화완료",
  INTERESTED: "관심",
  CALLBACK: "재통화",
  HOLD: "보류",
  REJECTED: "거절",
}

const logCallSchema = z.object({
  businessId: z.string().uuid(),
  outcome: z.enum(CALL_OUTCOMES),
  memo: z.string().max(2000).optional(),
  nextActionAt: z.string().datetime().nullable().optional(),
})

export async function logCallOutcome(input: z.infer<typeof logCallSchema>): Promise<ActionResult> {
  const parsed = logCallSchema.parse(input)
  const { supabase, currentUser } = await requireWorkspace()

  const { data: business } = await supabase
    .from("businesses")
    .select("id, lead_status, workspace_id")
    .eq("id", parsed.businessId)
    .single()
  if (!business) return { ok: false, message: "업체를 찾을 수 없습니다." }

  const toStatus = OUTCOME_TO_STATUS[parsed.outcome]

  const { error: updateError } = await supabase
    .from("businesses")
    .update({
      lead_status: toStatus,
      next_action_at: parsed.nextActionAt ?? null,
      last_contacted_at: new Date().toISOString(),
    })
    .eq("id", parsed.businessId)

  if (updateError) return { ok: false, message: "저장에 실패했습니다." }

  const activityType: ActivityType = parsed.outcome === "CONNECTED" ? "CALL_CONNECTED" : "CALL_ATTEMPT"

  await supabase.from("activities").insert({
    workspace_id: business.workspace_id,
    business_id: parsed.businessId,
    activity_type: activityType,
    actor_id: currentUser.userId,
    title: `통화결과: ${OUTCOME_LABEL[parsed.outcome]}`,
    content: parsed.memo ?? null,
    from_status: business.lead_status,
    to_status: toStatus,
    occurred_at: new Date().toISOString(),
  })

  revalidatePath("/calls")
  revalidatePath("/businesses")
  revalidatePath(`/businesses/${parsed.businessId}`)
  revalidatePath("/dashboard")
  return { ok: true, message: `${OUTCOME_LABEL[parsed.outcome]}로 기록했습니다.` }
}

/** PRODUCT_SPEC.md: 수신거부 등록 시 확인창을 띄우고 저장 후 콜 대기열에서 즉시 제거한다. */
const doNotCallSchema = z.object({
  businessId: z.string().uuid(),
  reason: z.string().max(500).optional(),
})

export async function registerDoNotCall(input: z.infer<typeof doNotCallSchema>): Promise<ActionResult> {
  const parsed = doNotCallSchema.parse(input)
  const { supabase, currentUser } = await requireWorkspace()

  const { data: business } = await supabase
    .from("businesses")
    .select("id, lead_status, workspace_id")
    .eq("id", parsed.businessId)
    .single()
  if (!business) return { ok: false, message: "업체를 찾을 수 없습니다." }

  const now = new Date().toISOString()
  const { error } = await supabase
    .from("businesses")
    .update({
      do_not_call: true,
      do_not_call_at: now,
      lead_status: "DO_NOT_CALL",
    })
    .eq("id", parsed.businessId)

  if (error) return { ok: false, message: "수신거부 등록에 실패했습니다." }

  await supabase.from("activities").insert({
    workspace_id: business.workspace_id,
    business_id: parsed.businessId,
    activity_type: "DO_NOT_CALL",
    actor_id: currentUser.userId,
    title: "수신거부 등록",
    content: parsed.reason ?? null,
    from_status: business.lead_status,
    to_status: "DO_NOT_CALL",
    occurred_at: now,
  })

  revalidatePath("/calls")
  revalidatePath("/businesses")
  revalidatePath(`/businesses/${parsed.businessId}`)
  return { ok: true, message: "수신거부로 등록했습니다. 콜 대기열에서 제외됩니다." }
}

/** 담당자 배정. */
const assignSchema = z.object({
  businessId: z.string().uuid(),
  assigneeId: z.string().uuid().nullable(),
})

export async function assignBusiness(input: z.infer<typeof assignSchema>): Promise<ActionResult> {
  const parsed = assignSchema.parse(input)
  const { supabase } = await requireWorkspace()

  const { error } = await supabase
    .from("businesses")
    .update({ assigned_to: parsed.assigneeId })
    .eq("id", parsed.businessId)

  if (error) return { ok: false, message: "담당자 배정에 실패했습니다." }
  revalidatePath("/businesses")
  revalidatePath(`/businesses/${parsed.businessId}`)
  revalidatePath("/calls")
  return { ok: true, message: "담당자를 배정했습니다." }
}

/**
 * PRODUCT_SPEC.md 8.2/21.1: 수동 포함은 자동 제외보다, 수동 제외는 높은 점수보다 우선한다.
 * manual_override=true로 표시된 업체는 추천엔진 재평가 대상에서 빠진다(score-business.ts 참고).
 */
const overrideSchema = z.object({
  businessId: z.string().uuid(),
  include: z.boolean(),
  reason: z.string().min(1).max(500),
})

export async function setManualOverride(input: z.infer<typeof overrideSchema>): Promise<ActionResult> {
  const parsed = overrideSchema.parse(input)
  const { supabase } = await requireWorkspace()

  const { error } = await supabase
    .from("businesses")
    .update({
      manual_override: true,
      override_reason: parsed.reason,
      grade: parsed.include ? "C" : "EXCLUDED",
    })
    .eq("id", parsed.businessId)

  if (error) return { ok: false, message: "수동 처리에 실패했습니다." }
  revalidatePath("/businesses")
  revalidatePath(`/businesses/${parsed.businessId}`)
  return {
    ok: true,
    message: parsed.include ? "수동으로 포함 처리했습니다." : "수동으로 제외 처리했습니다.",
  }
}
