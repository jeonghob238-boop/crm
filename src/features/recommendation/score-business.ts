import { calculateAddressScore } from "./address-score"
import { calculateContactScore } from "./contact-score"
import { calculateDataQualityScore } from "./data-quality-score"
import { calculateFreshnessScore } from "./freshness-score"
import { calculateGrade } from "./grade"
import { matchIndustry } from "./match-industry"
import { generateReasons } from "./reasons"
import { calculateSelectedRegionScore, DEFAULT_REGION_MATCHER, type RegionMatcher } from "./region-match"
import type { RecommendationRule, ScorableBusiness, ScoreResult } from "./types"

const CLOSED_STATUS_KEYWORDS = ["폐업", "휴업", "영업정지"]

/**
 * PRODUCT_SPEC.md 8.1: 영업 중이지 않은 사업장은 추천하지 않는다.
 * 업종명 키워드(EXCLUDE 규칙)와는 별개로, 원본 영업상태 컬럼이 있는 소스(공공 인허가데이터 등)를
 * 위한 상태 기반 판정이다. 이 QDB(포털DB) 소스는 source_status가 항상 비어 있어 해당 없음.
 */
function isClosed(sourceStatus: string | null): boolean {
  if (!sourceStatus) return false
  return CLOSED_STATUS_KEYWORDS.some((keyword) => sourceStatus.includes(keyword))
}

/**
 * PRODUCT_SPEC.md 21.1 시나리오 6·7: 수동 포함/제외는 자동 판정보다 항상 우선한다.
 * 호출자(배치 저장, 재평가 API)는 manual_override=true인 업체에 대해 이 함수를 부르는 대신
 * shouldRecalculateScore로 먼저 걸러 기존 score/grade/override_reason을 그대로 둬야 한다.
 */
export function shouldRecalculateScore(manualOverride: boolean): boolean {
  return !manualOverride
}

export interface ScoreBusinessOptions {
  rules: readonly RecommendationRule[]
  regionMatcher?: RegionMatcher
  now?: Date
}

/**
 * PRODUCT_SPEC.md 8.4 추천점수 계산의 단일 진입점. 순수함수라 업로드 배치 저장과
 * /api/recommendations/recalculate(재평가) 양쪽에서 그대로 재사용한다.
 *
 * manual_override=true인 업체는 호출자가 이 함수를 아예 부르지 않아야 한다(수동 판정 유지 —
 * PRODUCT_SPEC.md 21.1 시나리오 6·7 "수동 포함/제외가 자동 판정보다 우선").
 */
export function scoreBusiness(business: ScorableBusiness, options: ScoreBusinessOptions): ScoreResult {
  const now = options.now ?? new Date()
  const regionMatcher = options.regionMatcher ?? DEFAULT_REGION_MATCHER

  if (isClosed(business.sourceStatus)) {
    return {
      score: 0,
      grade: "EXCLUDED",
      breakdown: {
        industryScore: 0,
        freshnessScore: 0,
        contactScore: 0,
        addressScore: 0,
        selectedRegionScore: 0,
        dataQualityScore: 0,
      },
      matchedCategory: null,
      excludedByKeyword: business.sourceStatus,
      reasons: [],
    }
  }

  const industryMatch = matchIndustry(business.industryName, options.rules)

  const breakdown = {
    industryScore: industryMatch.industryScore,
    freshnessScore: calculateFreshnessScore(business.openedAt, now),
    contactScore: calculateContactScore({
      phoneNormalized: business.phoneNormalized,
      isPhoneMasked: business.isPhoneMasked,
    }),
    addressScore: calculateAddressScore({
      isRoadAddress: business.isRoadAddress,
      city: business.city,
      geocodeStatus: business.geocodeStatus,
    }),
    selectedRegionScore: calculateSelectedRegionScore(business, regionMatcher),
    dataQualityScore: calculateDataQualityScore({
      isNameMasked: business.isNameMasked,
      industryName: business.industryName,
      openedAt: business.openedAt,
      businessNo: business.businessNo,
    }),
  }

  // 제외 키워드에 매칭되면 업종점수 외 다른 항목은 무의미하므로 총점 0으로 확정한다
  // (PRODUCT_SPEC.md 21.1 시나리오 1: 일반음식점은 0점·제외).
  if (industryMatch.excludedByKeyword) {
    return {
      score: 0,
      grade: "EXCLUDED",
      breakdown: {
        industryScore: 0,
        freshnessScore: 0,
        contactScore: 0,
        addressScore: 0,
        selectedRegionScore: 0,
        dataQualityScore: 0,
      },
      matchedCategory: null,
      excludedByKeyword: industryMatch.excludedByKeyword,
      reasons: [],
    }
  }

  const score =
    breakdown.industryScore +
    breakdown.freshnessScore +
    breakdown.contactScore +
    breakdown.addressScore +
    breakdown.selectedRegionScore +
    breakdown.dataQualityScore

  const grade = calculateGrade(score)

  const reasons =
    grade === "EXCLUDED"
      ? []
      : generateReasons({
          breakdown,
          matchedCategory: industryMatch.matchedCategory,
          openedAt: business.openedAt,
          openedAtSource: business.openedAtSource,
          isRoadAddress: business.isRoadAddress,
          city: business.city,
          province: business.province,
          now,
        })

  return {
    score,
    grade,
    breakdown,
    matchedCategory: industryMatch.matchedCategory,
    excludedByKeyword: null,
    reasons,
  }
}
