import type { SupabaseClient } from "@supabase/supabase-js"

import type { Database } from "@/types/supabase"
import type { RecommendationRule } from "./types"

type RuleRow = Database["public"]["Tables"]["recommendation_rules"]["Row"]

/**
 * 워크스페이스가 실제로 보는 유효 규칙(시스템 기본 + 워크스페이스 오버라이드)을 계산한다.
 *
 * 시스템 기본 규칙(workspace_id=NULL)은 모든 워크스페이스가 공유하므로, "이 워크스페이스에서만
 * 끄기" 같은 조정은 시스템 행을 직접 수정하는 게 아니라 같은 (rule_type, category, keyword)의
 * 워크스페이스 전용 행을 추가해서 표현한다(RLS도 workspace_id가 NULL인 행의 수정을 막는다 —
 * 그렇지 않으면 한 워크스페이스의 설정이 다른 모든 워크스페이스에 영향을 준다). 워크스페이스 행이
 * 있으면 그것으로 시스템 행을 덮어쓰고, 없으면 시스템 기본값을 그대로 쓴다.
 */
function resolveOverrides(rows: RuleRow[]): RuleRow[] {
  const byKey = new Map<string, RuleRow>()
  for (const row of rows) {
    const key = `${row.rule_type}::${row.category}::${row.keyword}`
    const existing = byKey.get(key)
    if (!existing || row.workspace_id !== null) {
      byKey.set(key, row)
    }
  }
  return Array.from(byKey.values())
}

async function fetchAllVisibleRules(
  supabase: SupabaseClient<Database>,
  workspaceId: string
): Promise<RuleRow[]> {
  const { data, error } = await supabase
    .from("recommendation_rules")
    .select("*")
    .or(`workspace_id.is.null,workspace_id.eq.${workspaceId}`)

  if (error || !data) return []
  return data
}

/** 활성 규칙만(오버라이드 반영) — 채점에 쓴다. */
export async function fetchActiveRules(
  supabase: SupabaseClient<Database>,
  workspaceId: string
): Promise<RecommendationRule[]> {
  const rows = resolveOverrides(await fetchAllVisibleRules(supabase, workspaceId))

  return rows
    .filter((row) => row.is_active)
    .map((row) => ({
      ruleType: row.rule_type,
      category: row.category,
      keyword: row.keyword,
      scoreValue: row.score_value,
      isActive: row.is_active,
    }))
}

/** 비활성 규칙 포함 전체(오버라이드 반영) — 규칙 관리 화면에 쓴다. */
export async function fetchAllRulesForManagement(
  supabase: SupabaseClient<Database>,
  workspaceId: string
): Promise<RuleRow[]> {
  return resolveOverrides(await fetchAllVisibleRules(supabase, workspaceId))
}

/**
 * recommendation_rules.version은 규칙별 값이라, 워크스페이스가 지금 보고 있는 "현재 규칙 버전"은
 * 활성 규칙들 중 최댓값으로 정의한다. 규칙을 추가·수정하면 그 규칙의 version을
 * (현재 값 + 1)로 올려 저장하고, business.rule_version이 이보다 낮으면 재평가 대상으로 본다.
 */
export async function getCurrentRuleVersion(
  supabase: SupabaseClient<Database>,
  workspaceId: string
): Promise<number> {
  const { data } = await supabase
    .from("recommendation_rules")
    .select("version")
    .or(`workspace_id.is.null,workspace_id.eq.${workspaceId}`)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle()

  return data?.version ?? 1
}
