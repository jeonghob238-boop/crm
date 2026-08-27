/**
 * V2 추천점수의 개별 항목 계산.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §10.2~10.4
 *
 * 전부 순수함수다. 각 함수는 자기 항목의 배점 상한을 넘지 않는다.
 */

import type { ConfidenceLevel } from "@/features/public-data/classify-new"
import { daysSince, isValidPastDate } from "@/features/public-data/classify-new"

import { SCORE_WEIGHTS_V2, type ScorableBusinessV2 } from "./types"

/**
 * §10.2 신규성 (최대 35).
 * 명세에 적힌 함수를 그대로 옮겼다. 구간과 신뢰도 계수를 임의로 바꾸지 않는다.
 *
 * 신뢰도 계수가 핵심이다. 인허가일만 있는 업체(MEDIUM)는 개업일이 확실한 업체보다
 * 10% 낮게 잡아, 같은 경과일이어도 근거가 약한 쪽이 뒤로 밀린다.
 */
export function calculateFreshnessScoreV2(
  ageDays: number | null,
  confidence: ConfidenceLevel,
): number {
  if (ageDays === null) return 0
  if (ageDays < 0) return 0

  const base =
    ageDays <= 14 ? 35 : ageDays <= 30 ? 30 : ageDays <= 60 ? 23 : ageDays <= 90 ? 17 : ageDays <= 180 ? 8 : 0

  const factor = confidence === "HIGH" ? 1 : confidence === "MEDIUM" ? 0.9 : 0.6

  return Math.round(base * factor)
}

/** 기준일에서 경과일을 구한다. 유효하지 않으면 null이라 신규성 0점이 된다. */
export function ageDaysOf(businessStartDate: string | null, now: Date = new Date()): number | null {
  if (!isValidPastDate(businessStartDate, now)) return null
  return daysSince(businessStartDate as string, now)
}

/**
 * V1 규칙의 업종점수(0~40 척도)를 V2의 0~30 척도로 환산한다.
 *
 * `recommendation_rules`는 V1 seed에서 40점 만점으로 저장되어 있다(의료 40 … 생활서비스 25).
 * V2 §10.1의 업종 배점은 30점이다. 규칙 테이블을 다시 시드하는 대신 환산하는 이유는
 * §8.7·§9.2가 "키워드와 점수는 DB에서 운영자가 수정한다"고 못박고 있어서다 —
 * 두 벌의 점수를 두면 운영자가 고친 값이 한쪽에만 반영되어 조용히 어긋난다.
 *
 * 환산 결과는 §10.3이 제시한 밴드에 정확히 들어간다(테스트로 고정):
 *   의료 40→30, 약국 38→29, 교육 36→27  (핵심 26~30)
 *   운동 34→26, 뷰티 32→24              (22~28)
 *   주거생활 31→23, 전문 27→20, 생활 25→19 (18~24)
 */
export const V1_INDUSTRY_SCORE_MAX = 40

export function rescaleIndustryScore(v1Score: number): number {
  if (v1Score <= 0) return 0
  const scaled = (v1Score / V1_INDUSTRY_SCORE_MAX) * SCORE_WEIGHTS_V2.industry
  return Math.min(SCORE_WEIGHTS_V2.industry, Math.round(scaled))
}

/**
 * §10.4 동선 적합도 (최대 15) — **검색단계 임시점수**.
 *
 * 명세는 검색단계와 경로단계를 명확히 나눈다. 경로단계 점수는 "기존 경로에 삽입했을 때
 * 늘어나는 실제 이동시간"이라 경로가 존재해야만 계산할 수 있다. 여기서는 아직 경로가 없으므로
 * 선택지역과의 일치도만 본다. 경로 확정 후 §10.4대로 다시 계산해 표시한다.
 *
 * 좌표가 없으면 만점을 주지 않는다. 방문 동선에 넣을 수 없는 업체이기 때문이다.
 */
export function calculateProximityScoreSearchStage(input: {
  sigungu: string | null
  hasCoordinates: boolean
  /** 사용자가 선택한 영업지역의 시군구명 목록. 비어 있으면 지역 필터가 없다는 뜻이다. */
  selectedSigungu: readonly string[]
}): number {
  const { sigungu, hasCoordinates, selectedSigungu } = input

  // 지역을 고르지 않은 상태에서는 지역 일치로 줄 세울 근거가 없다.
  // 이때 0점을 주면 모든 업체가 15점을 잃어 등급 분포가 통째로 내려앉으므로 중간값을 준다.
  if (selectedSigungu.length === 0) {
    return hasCoordinates ? 8 : 4
  }

  if (!sigungu) return 0

  const normalized = sigungu.replace(/\s+/g, "")
  const matches = selectedSigungu.some((selected) => {
    const target = selected.replace(/\s+/g, "")
    return normalized.includes(target) || target.includes(normalized)
  })

  if (!matches) return 0

  // 선택지역 안이면서 좌표까지 있어야 실제 동선에 넣을 수 있다.
  return hasCoordinates ? SCORE_WEIGHTS_V2.proximity : 9
}

/**
 * 주소·좌표 품질 (최대 10).
 * §10.1: "방문 가능한 상세주소와 지오코딩 신뢰도".
 */
export function calculateAddressScoreV2(input: {
  normalizedAddress: string | null
  sigungu: string | null
  latitude: number | null
  longitude: number | null
  coordinateSource: "SOURCE_PROVIDED" | "NAVER_GEOCODE" | null
}): number {
  let score = 0

  const address = input.normalizedAddress?.trim() ?? ""
  if (address !== "") {
    score += 3
    // 번지·건물번호까지 있어야 실제로 찾아갈 수 있다. 숫자가 하나도 없으면 상세주소가 아니다.
    if (/\d/.test(address)) score += 2
  }

  if (input.sigungu) score += 1

  if (input.latitude !== null && input.longitude !== null) {
    // 소스가 직접 준 좌표(HIRA XPos/YPos)는 지오코딩 추정보다 신뢰도가 높다.
    score += input.coordinateSource === "SOURCE_PROVIDED" ? 4 : 3
  }

  return Math.min(SCORE_WEIGHTS_V2.address, score)
}

/**
 * 연락 가능성 (최대 5).
 *
 * §2.3·§9.4: 전화번호가 없다는 이유로 제외하지 않는다. 배점을 5점으로 낮게 둔 것이
 * V2의 방문 우선 원칙을 점수에 반영하는 방식이다 — 전화번호가 없어도
 * 신규성 35 + 업종 30이 좋으면 A급에 도달한다(§10.5 마지막 문장).
 */
export function calculateContactScoreV2(publicPhone: string | null): number {
  if (!publicPhone) return 0
  const digits = publicPhone.replace(/[^0-9]/g, "")
  if (digits.length < 8) return 0
  return SCORE_WEIGHTS_V2.contact
}

/**
 * 출처·데이터 품질 (최대 5).
 * §10.1: "소스 신뢰도, 상태, 중복·오류 여부".
 */
export function calculateSourceQualityScore(input: {
  sourceCode: string
  operationStatus: ScorableBusinessV2["operationStatus"]
  hasDuplicateWarning: boolean
}): number {
  let score = 0

  // 공공 API 원본은 사람이 올린 파일보다 신뢰도가 높다.
  score += input.sourceCode === "MANUAL" ? 1 : 3

  if (input.operationStatus === "OPEN") score += 2

  if (input.hasDuplicateWarning) score -= 2

  return Math.max(0, Math.min(SCORE_WEIGHTS_V2.sourceQuality, score))
}
