import type { BusinessGrade, OpenedAtSource } from "@/types/domain"

export type RuleType = "INCLUDE" | "EXCLUDE" | "SCORE"

export interface RecommendationRule {
  ruleType: RuleType
  category: string
  keyword: string
  scoreValue: number
  isActive: boolean
}

/** score-business.ts가 필요로 하는 업체 필드만 뽑은 최소 입력 형태. */
export interface ScorableBusiness {
  industryName: string
  openedAt: string | null
  openedAtSource: OpenedAtSource
  phoneNormalized: string | null
  isPhoneMasked: boolean
  isRoadAddress: boolean
  city: string | null
  province: string | null
  geocodeStatus: "PENDING" | "SUCCESS" | "FAILED"
  isNameMasked: boolean
  businessNo: string | null
  sourceStatus: string | null
}

export interface RecommendationReason {
  label: string
}

export interface ScoreBreakdown {
  industryScore: number
  freshnessScore: number
  contactScore: number
  addressScore: number
  selectedRegionScore: number
  dataQualityScore: number
}

export interface ScoreResult {
  score: number
  grade: BusinessGrade
  breakdown: ScoreBreakdown
  matchedCategory: string | null
  excludedByKeyword: string | null
  reasons: RecommendationReason[]
}
