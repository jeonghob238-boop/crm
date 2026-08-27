/**
 * V2 점수를 V1 컬럼(`score`/`grade`)에 함께 기록하기 위한 매핑.
 *
 * 왜 두 벌을 쓰는가:
 * V1 UI·필터·정렬(`/businesses` 목록, 최소점수 필터, 등급 필터, score 정렬)이 전부
 * `businesses.score`/`grade`를 본다. V2 수집 경로가 새 컬럼에만 쓰면 수집된 업체가
 * 목록에서 **조용히 사라진다** — score 기본값 0, grade 기본값 EXCLUDED이기 때문이다.
 *
 * V1 UI를 한 번에 전부 V2로 옮기는 대신, 수집 시점에 V1 컬럼도 채워
 * 기존 화면이 그대로 동작하게 한다. V2 컬럼은 A+ 구분과 §10.6 추천이유처럼
 * V1이 표현하지 못하는 정보를 담는다.
 *
 * 정확한 값은 언제나 V2 컬럼이다. V1 컬럼은 레거시 화면을 위한 파생값이다.
 */

import type { BusinessGrade } from "@/types/domain"

import type { RecommendationGradeV2 } from "./types"

/**
 * V2 등급을 V1 등급으로 낮춰 매핑한다.
 *
 * V1에는 A+가 없어 A로 합친다. 정렬은 점수로 하므로 A+와 A가 섞여도 순서는 유지된다.
 * D는 V1의 EXCLUDED로 보낸다 — V1에서 "기본 화면 숨김"에 해당하는 등급이 그것뿐이라
 * §10.5의 "D: 기본 숨김"과 동작이 맞는다.
 */
export function toLegacyGrade(grade: RecommendationGradeV2): BusinessGrade {
  switch (grade) {
    case "A_PLUS":
    case "A":
      return "A"
    case "B":
      return "B"
    case "C":
      return "C"
    case "D":
    case "EXCLUDED":
      return "EXCLUDED"
  }
}

/**
 * 화면에 보여줄 점수·등급을 고른다.
 *
 * `recommendation_scored_at`이 있으면 V2 경로로 수집·채점된 업체다.
 * 없으면 V1 QDB 업로드로 들어온 업체이므로 V1 값을 쓴다.
 */
export function resolveDisplayScore(row: {
  score: number
  grade: BusinessGrade
  recommendation_score: number
  recommendation_grade: RecommendationGradeV2
  recommendation_scored_at: string | null
}): { score: number; grade: BusinessGrade | RecommendationGradeV2; isV2: boolean } {
  if (row.recommendation_scored_at) {
    return { score: row.recommendation_score, grade: row.recommendation_grade, isV2: true }
  }
  return { score: row.score, grade: row.grade, isV2: false }
}
