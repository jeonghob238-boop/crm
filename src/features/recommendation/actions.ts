"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { requireCurrentUser } from "@/features/auth/session"
import { createClient } from "@/lib/supabase/server"
import { getCurrentRuleVersion } from "./fetch-rules"
import { runRecalculation } from "./recalculate"

async function requireAdminWorkspace() {
  const currentUser = await requireCurrentUser()
  if (!currentUser.workspace.roles.includes("ADMIN")) {
    throw new Error("관리자만 추천규칙을 수정할 수 있습니다.")
  }
  return currentUser.workspace.workspaceId
}

const toggleSchema = z.object({
  ruleType: z.enum(["INCLUDE", "EXCLUDE", "SCORE"]),
  category: z.string().min(1),
  keyword: z.string().min(1),
  scoreValue: z.number().int().min(0).max(100),
  nextIsActive: z.boolean(),
})

/**
 * 규칙을 켜고 끈다. 시스템 기본 규칙(workspace_id=NULL)은 RLS상 직접 수정할 수 없으므로,
 * 같은 (rule_type, category, keyword)의 워크스페이스 전용 오버라이드 행을 만들거나 갱신한다
 * (fetch-rules.ts의 resolveOverrides가 이 오버라이드를 우선 적용한다).
 */
export async function toggleRule(input: z.infer<typeof toggleSchema>) {
  const parsed = toggleSchema.parse(input)
  const workspaceId = await requireAdminWorkspace()
  const supabase = await createClient()

  const { data: existingOverride } = await supabase
    .from("recommendation_rules")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("rule_type", parsed.ruleType)
    .eq("category", parsed.category)
    .eq("keyword", parsed.keyword)
    .maybeSingle()

  const nextVersion = (await getCurrentRuleVersion(supabase, workspaceId)) + 1

  if (existingOverride) {
    await supabase
      .from("recommendation_rules")
      .update({ is_active: parsed.nextIsActive, version: nextVersion })
      .eq("id", existingOverride.id)
  } else {
    await supabase.from("recommendation_rules").insert({
      workspace_id: workspaceId,
      rule_type: parsed.ruleType,
      category: parsed.category,
      keyword: parsed.keyword,
      score_value: parsed.scoreValue,
      is_active: parsed.nextIsActive,
      priority: parsed.ruleType === "EXCLUDE" ? 0 : 1,
      version: nextVersion,
    })
  }

  revalidatePath("/rules")
}

const addRuleSchema = z.object({
  ruleType: z.enum(["INCLUDE", "EXCLUDE"]),
  category: z.string().min(1).max(50),
  keyword: z.string().min(1).max(50),
  scoreValue: z.number().int().min(0).max(100),
})

/** 새 커스텀 키워드를 이 워크스페이스에만 추가한다. */
export async function addCustomRule(formData: FormData) {
  const parsed = addRuleSchema.safeParse({
    ruleType: formData.get("ruleType"),
    category: formData.get("category"),
    keyword: formData.get("keyword"),
    scoreValue: Number(formData.get("scoreValue") ?? 0),
  })
  if (!parsed.success) return { ok: false, message: "입력값을 확인해 주세요." }

  const workspaceId = await requireAdminWorkspace()
  const supabase = await createClient()
  const nextVersion = (await getCurrentRuleVersion(supabase, workspaceId)) + 1

  const { error } = await supabase.from("recommendation_rules").insert({
    workspace_id: workspaceId,
    rule_type: parsed.data.ruleType,
    category: parsed.data.category,
    keyword: parsed.data.keyword,
    score_value: parsed.data.ruleType === "EXCLUDE" ? 0 : parsed.data.scoreValue,
    is_active: true,
    priority: parsed.data.ruleType === "EXCLUDE" ? 0 : 1,
    version: nextVersion,
  })

  if (error) return { ok: false, message: "규칙 추가에 실패했습니다." }

  revalidatePath("/rules")
  return { ok: true, message: "규칙을 추가했습니다." }
}

/** 이 워크스페이스가 직접 추가한 규칙만 삭제할 수 있다(RLS가 시스템 행 삭제를 막는다). */
export async function deleteCustomRule(ruleId: string) {
  await requireAdminWorkspace()
  const supabase = await createClient()
  await supabase.from("recommendation_rules").delete().eq("id", ruleId)
  revalidatePath("/rules")
}

/** PRODUCT_SPEC.md 8.7: 규칙 변경 후 기존 업체를 다시 계산하는 재평가 기능. */
export async function recalculateRecommendations() {
  const workspaceId = await requireAdminWorkspace()
  const supabase = await createClient()
  const result = await runRecalculation(supabase, workspaceId)
  revalidatePath("/rules")
  return result
}
