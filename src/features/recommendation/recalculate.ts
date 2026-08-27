import type { SupabaseClient } from "@supabase/supabase-js"

import type { Database, Json } from "@/types/supabase"
import { fetchActiveRules, getCurrentRuleVersion } from "./fetch-rules"
import { scoreBusiness } from "./score-business"

const PAGE_SIZE = 500

type BusinessUpdate = Database["public"]["Tables"]["businesses"]["Update"]

export interface RecalculateResult {
  recalculatedCount: number
  gradeCounts: Record<string, number>
  ruleVersion: number
}

/**
 * PRODUCT_SPEC.md 8.7 "재평가" 작업의 실제 구현. Route Handler와 규칙 관리 화면의 서버 액션이
 * 둘 다 이 함수를 직접 호출한다(자기 자신에게 HTTP 요청을 보내는 방식은 쿠키 전달이 번거롭고
 * 느려서 피한다). manual_override=true인 업체는 이미 조회 대상에서 제외한다
 * (21.1 시나리오 6·7).
 */
export async function runRecalculation(
  supabase: SupabaseClient<Database>,
  workspaceId: string
): Promise<RecalculateResult> {
  const [rules, ruleVersion] = await Promise.all([
    fetchActiveRules(supabase, workspaceId),
    getCurrentRuleVersion(supabase, workspaceId),
  ])

  const gradeCounts: Record<string, number> = { A: 0, B: 0, C: 0, EXCLUDED: 0 }
  let recalculatedCount = 0
  let from = 0

  for (;;) {
    const { data: businesses, error } = await supabase
      .from("businesses")
      .select(
        "id, industry_name, opened_at, opened_at_source, phone_normalized, is_phone_masked, is_road_address, city, province, geocode_status, is_name_masked, business_no, source_status"
      )
      .eq("workspace_id", workspaceId)
      .eq("manual_override", false)
      .is("deleted_at", null)
      .range(from, from + PAGE_SIZE - 1)

    if (error) {
      console.error("[recommendation/recalculate] fetch failed", error)
      break
    }
    if (!businesses || businesses.length === 0) break

    for (const business of businesses) {
      const result = scoreBusiness(
        {
          industryName: business.industry_name,
          openedAt: business.opened_at,
          openedAtSource: business.opened_at_source,
          phoneNormalized: business.phone_normalized,
          isPhoneMasked: business.is_phone_masked,
          isRoadAddress: business.is_road_address,
          city: business.city,
          province: business.province,
          geocodeStatus: business.geocode_status,
          isNameMasked: business.is_name_masked,
          businessNo: business.business_no,
          sourceStatus: business.source_status,
        },
        { rules }
      )

      const patch: BusinessUpdate = {
        score: result.score,
        grade: result.grade,
        recommendation_reasons: result.reasons as unknown as Json,
        rule_version: ruleVersion,
        industry_category: result.matchedCategory,
      }

      const { error: updateError } = await supabase
        .from("businesses")
        .update(patch)
        .eq("id", business.id)

      if (updateError) {
        console.error("[recommendation/recalculate] update failed", business.id, updateError)
        continue
      }

      gradeCounts[result.grade] += 1
      recalculatedCount += 1
    }

    if (businesses.length < PAGE_SIZE) break
    from += PAGE_SIZE
  }

  return { recalculatedCount, gradeCounts, ruleVersion }
}
