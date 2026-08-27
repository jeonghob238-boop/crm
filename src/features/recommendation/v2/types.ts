/**
 * V2 추천점수 모델의 타입.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §10
 *
 * V1(`../types.ts`)과 배점·등급이 다르다. V1 모듈을 고치지 않고 나란히 두는 이유:
 * V1 QDB 업로드 경로가 아직 살아 있고(V2 §6.2에서 보조 수단으로 유지), V2 §0.3이
 * 작동 중인 코드의 전면 재작성을 금지한다. 수집 파이프라인이 V2로 넘어간 뒤에
 * V1 경로를 이쪽으로 옮긴다.
 */

import type { ConfidenceLevel, FreshnessTier } from "@/features/public-data/classify-new"

/** §10.5 등급. V1의 A/B/C/EXCLUDED와 다르다. */
export type RecommendationGradeV2 = "A_PLUS" | "A" | "B" | "C" | "D" | "EXCLUDED"

/** §9.3 제외 사유. 원본을 지우지 않고 사유를 남긴다. */
export type ExclusionReason =
  | "FOOD_SERVICE"
  | "ENTERTAINMENT"
  | "B2B_ONLY"
  | "NOT_OPERATING"
  | "DO_NOT_VISIT"
  | "ADDRESS_UNKNOWN"
  | "KEYWORD"

/** §10.1 100점 모델의 여섯 항목. */
export interface ScoreBreakdownV2 {
  /** §10.2 신규성 (35) */
  freshnessScore: number
  /** §10.3 업종 적합도 (30) */
  industryScore: number
  /** §10.4 동선 적합도 (15) */
  proximityScore: number
  /** 주소·좌표 품질 (10) */
  addressScore: number
  /** 연락 가능성 (5) */
  contactScore: number
  /** 출처·데이터 품질 (5) */
  sourceQualityScore: number
}

export const SCORE_WEIGHTS_V2 = {
  freshness: 35,
  industry: 30,
  proximity: 15,
  address: 10,
  contact: 5,
  sourceQuality: 5,
} as const

/** 여섯 항목의 최대치 합이 정확히 100이어야 한다. 테스트가 이를 고정한다. */
export const MAX_SCORE_V2 = 100

export interface ScorableBusinessV2 {
  /** 소스의 원본 업종명. `recommendation_rules` 키워드 매칭에 쓴다. */
  industryName: string

  /** §8.2가 고른 기준일과 그 신뢰도. `first_seen_at`이 아니다. */
  businessStartDate: string | null
  startDateConfidence: ConfidenceLevel

  /** §7.4 표준 모델의 영업상태. */
  operationStatus: "OPEN" | "SUSPENDED" | "CLOSED" | "UNKNOWN"

  publicPhone: string | null

  /** 방문 가능한 상세주소인지 판정하기 위한 값들. */
  normalizedAddress: string | null
  sigungu: string | null
  latitude: number | null
  longitude: number | null
  /** 좌표를 소스가 직접 줬는지(HIRA XPos/YPos), 지오코딩 결과인지. */
  coordinateSource: "SOURCE_PROVIDED" | "NAVER_GEOCODE" | null

  /** 출처·데이터 품질 판정용. */
  sourceCode: string
  hasDuplicateWarning: boolean

  /** 사용자가 명시적으로 배제한 업체. 점수와 무관하게 우선한다. */
  doNotVisit: boolean
}

export interface RecommendationReasonV2 {
  label: string
}

export interface ScoreResultV2 {
  score: number
  grade: RecommendationGradeV2
  /**
   * §8.3 신규 구간. 등급과 별개로 반환한다.
   * 기본 화면 노출은 등급만으로 결정할 수 없고 이 값을 함께 봐야 한다
   * (`isVisibleByDefaultV2` 주석 참고).
   */
  freshnessTier: FreshnessTier
  breakdown: ScoreBreakdownV2
  matchedCategory: string | null
  excluded: boolean
  excludedReason: ExclusionReason | null
  excludedByKeyword: string | null
  reasons: RecommendationReasonV2[]
}
