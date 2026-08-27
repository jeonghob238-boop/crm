/**
 * V2 등급 판정.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §10.5
 *
 * V1의 A/B/C/EXCLUDED(85/70/55)와 경계가 다르다. V2는 D등급까지 두어
 * "점수가 낮다"와 "아예 제외됐다"를 구분한다 — §9.3이 음식점 자료를 삭제하지 않고
 * `excluded_reason`으로 보존하라고 하기 때문에, 제외와 저점수는 다른 상태여야 한다.
 */

import type { FreshnessTier } from "@/features/public-data/classify-new"

import type { RecommendationGradeV2 } from "./types"

export function calculateGradeV2(score: number): RecommendationGradeV2 {
  if (score >= 85) return "A_PLUS"
  if (score >= 70) return "A"
  if (score >= 55) return "B"
  if (score >= 40) return "C"
  return "D"
}

/** 화면 표시용 한글 라벨. 등급 코드를 UI에 그대로 노출하지 않는다. */
export const GRADE_LABELS_V2: Record<RecommendationGradeV2, string> = {
  A_PLUS: "A+",
  A: "A",
  B: "B",
  C: "C",
  D: "D",
  EXCLUDED: "제외",
}

/** §10.5 기본 행동. 등급만 보고 다음 행동을 알 수 있게 한다. */
export const GRADE_ACTIONS_V2: Record<RecommendationGradeV2, string> = {
  A_PLUS: "오늘 또는 다음 영업일 방문",
  A: "우선방문",
  B: "동선이 맞으면 방문",
  C: "후보 부족 시 표시",
  D: "기본 숨김",
  EXCLUDED: "추천·동선에서 제외",
}

/**
 * 등급만 놓고 본 기본 노출 여부. §10.5의 "기본 숨김"을 코드로 옮긴 것이다.
 *
 * 주의: 이것만으로 기본 화면 노출을 결정하면 안 된다. `isVisibleByDefaultV2`를 쓴다.
 */
export function isVisibleByDefault(grade: RecommendationGradeV2): boolean {
  return grade === "A_PLUS" || grade === "A" || grade === "B"
}

/**
 * 기본 화면·동선에 노출할지의 실제 판정.
 *
 * 등급과 신규 구간을 **함께** 본다. 점수만으로는 §8.3의 "OLD 기본 숨김"을 표현할 수 없기 때문이다.
 * 100점 모델에서 신규성은 35점뿐이라, 3년 전 개업한 치과도 업종·주소·좌표·연락처가 완벽하면
 * 65점(B등급)이 되어 기본 목록에 남는다. 그러면 V2의 제품 정의("최근 개업 사업장을 찾는다")가
 * 깨지고, 영업사원은 이미 몇 년 된 업체를 매일 다시 보게 된다.
 *
 * §8.3이 `OLD`(181일 이상)와 `UNKNOWN`(기준 날짜 없음)을 기본 숨김·분리로 못박은 이유가 이것이다.
 * `UNKNOWN`은 버리는 게 아니라 '발견 신규' 목록에서 따로 다룬다(§8.2).
 */
export function isVisibleByDefaultV2(input: {
  grade: RecommendationGradeV2
  freshnessTier: FreshnessTier
}): boolean {
  if (input.freshnessTier === "OLD" || input.freshnessTier === "UNKNOWN") return false
  return isVisibleByDefault(input.grade)
}
