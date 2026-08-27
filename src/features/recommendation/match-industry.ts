import type { RecommendationRule } from "./types"

export interface IndustryMatchResult {
  excludedByKeyword: string | null
  matchedCategory: string | null
  industryScore: number
}

/**
 * PRODUCT_SPEC.md 8.2/8.3: 제외 키워드가 하나라도 업종명에 포함되면 즉시 제외하고(수동 포함 제외),
 * 아니면 포함 키워드 중 가장 높은 업종 기본점수를 준다. 규칙은 항상 DB(recommendation_rules)에서
 * 읽은 목록을 받는다 — 키워드를 코드에 하드코딩하지 않는다(PRODUCT_SPEC.md 8.7).
 */
export function matchIndustry(
  industryName: string,
  rules: readonly RecommendationRule[]
): IndustryMatchResult {
  const activeRules = rules.filter((r) => r.isActive)

  const excludeMatch = activeRules.find(
    (r) => r.ruleType === "EXCLUDE" && industryName.includes(r.keyword)
  )
  if (excludeMatch) {
    return { excludedByKeyword: excludeMatch.keyword, matchedCategory: null, industryScore: 0 }
  }

  const includeMatches = activeRules.filter(
    (r) => r.ruleType === "INCLUDE" && industryName.includes(r.keyword)
  )
  if (includeMatches.length === 0) {
    return { excludedByKeyword: null, matchedCategory: null, industryScore: 0 }
  }

  const best = includeMatches.reduce((a, b) => (b.scoreValue > a.scoreValue ? b : a))
  return { excludedByKeyword: null, matchedCategory: best.category, industryScore: best.scoreValue }
}
