/**
 * V2 추천점수 단일 진입점.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §9~10
 *
 * 순수함수다. 수집 파이프라인과 재평가 양쪽에서 그대로 쓴다.
 * 업종 키워드는 항상 `recommendation_rules`에서 읽어 넘긴다 — 코드에 하드코딩하지 않는다(§9.2).
 */

import { classifyFreshnessTier } from "@/features/public-data/classify-new"

import { matchIndustry } from "../match-industry"
import type { RecommendationRule } from "../types"
import {
  ageDaysOf,
  calculateAddressScoreV2,
  calculateContactScoreV2,
  calculateFreshnessScoreV2,
  calculateProximityScoreSearchStage,
  calculateSourceQualityScore,
  rescaleIndustryScore,
} from "./component-scores"
import { calculateGradeV2 } from "./grade"
import { generateReasonsV2 } from "./reasons"
import type {
  ExclusionReason,
  ScorableBusinessV2,
  ScoreBreakdownV2,
  ScoreResultV2,
} from "./types"

const ZERO_BREAKDOWN: ScoreBreakdownV2 = {
  freshnessScore: 0,
  industryScore: 0,
  proximityScore: 0,
  addressScore: 0,
  contactScore: 0,
  sourceQualityScore: 0,
}

export interface ScoreBusinessV2Options {
  rules: readonly RecommendationRule[]
  /** 사용자가 선택한 영업지역의 시군구명. 비우면 지역 가중 없이 계산한다. */
  selectedSigungu?: readonly string[]
  /** §10.4 경로단계에서만 채운다. 경로 확정 후 재계산할 때 넘긴다. */
  addedTravelMinutes?: number | null
  now?: Date
}

/**
 * §9.3 제외 판정. 점수 계산 **전에** 걸러낸다.
 * §10.3 마지막 줄: "음식·유흥·폐업: 점수계산 전에 제외".
 *
 * 제외해도 레코드를 버리지 않고 사유를 남긴다(§9.3: "원본 수집단계에서 삭제하지 않고
 * excluded_reason으로 보존할 수 있으나 기본 화면과 동선에서는 제외한다").
 */
function determineExclusion(
  business: ScorableBusinessV2,
  excludedByKeyword: string | null,
): ExclusionReason | null {
  if (business.doNotVisit) return "DO_NOT_VISIT"

  if (business.operationStatus === "CLOSED" || business.operationStatus === "SUSPENDED") {
    return "NOT_OPERATING"
  }

  // 주소가 없으면 방문할 수 없다. §9.3 "주소 미상이고 보완 가능성이 낮은 업체".
  const hasAddress = (business.normalizedAddress?.trim() ?? "") !== ""
  if (!hasAddress && business.latitude === null) return "ADDRESS_UNKNOWN"

  if (excludedByKeyword) return "KEYWORD"

  return null
}

export function scoreBusinessV2(
  business: ScorableBusinessV2,
  options: ScoreBusinessV2Options,
): ScoreResultV2 {
  const now = options.now ?? new Date()
  const selectedSigungu = options.selectedSigungu ?? []

  const industryMatch = matchIndustry(business.industryName, options.rules)
  const exclusion = determineExclusion(business, industryMatch.excludedByKeyword)

  if (exclusion) {
    return {
      score: 0,
      grade: "EXCLUDED",
      freshnessTier: classifyFreshnessTier(business.businessStartDate, now),
      breakdown: ZERO_BREAKDOWN,
      matchedCategory: null,
      excluded: true,
      excludedReason: exclusion,
      excludedByKeyword: industryMatch.excludedByKeyword,
      reasons: [],
    }
  }

  const ageDays = ageDaysOf(business.businessStartDate, now)
  const hasCoordinates = business.latitude !== null && business.longitude !== null

  const breakdown: ScoreBreakdownV2 = {
    freshnessScore: calculateFreshnessScoreV2(ageDays, business.startDateConfidence),
    industryScore: rescaleIndustryScore(industryMatch.industryScore),
    proximityScore: calculateProximityScoreSearchStage({
      sigungu: business.sigungu,
      hasCoordinates,
      selectedSigungu,
    }),
    addressScore: calculateAddressScoreV2({
      normalizedAddress: business.normalizedAddress,
      sigungu: business.sigungu,
      latitude: business.latitude,
      longitude: business.longitude,
      coordinateSource: business.coordinateSource,
    }),
    contactScore: calculateContactScoreV2(business.publicPhone),
    sourceQualityScore: calculateSourceQualityScore({
      sourceCode: business.sourceCode,
      operationStatus: business.operationStatus,
      hasDuplicateWarning: business.hasDuplicateWarning,
    }),
  }

  const score =
    breakdown.freshnessScore +
    breakdown.industryScore +
    breakdown.proximityScore +
    breakdown.addressScore +
    breakdown.contactScore +
    breakdown.sourceQualityScore

  const grade = calculateGradeV2(score)

  const reasons = generateReasonsV2({
    ageDays,
    startDateBasis:
      business.startDateConfidence === "HIGH"
        ? "OPENED_AT"
        : business.businessStartDate
          ? "PERMIT_DATE"
          : "UNKNOWN",
    matchedCategory: industryMatch.matchedCategory,
    industryName: business.industryName,
    hasPhone: breakdown.contactScore > 0,
    addedTravelMinutes: options.addedTravelMinutes ?? null,
    inSelectedRegion: breakdown.proximityScore > 0 && selectedSigungu.length > 0,
    sigungu: business.sigungu,
  })

  return {
    score,
    grade,
    freshnessTier: classifyFreshnessTier(business.businessStartDate, now),
    breakdown,
    matchedCategory: industryMatch.matchedCategory,
    excluded: false,
    excludedReason: null,
    excludedByKeyword: null,
    reasons,
  }
}
