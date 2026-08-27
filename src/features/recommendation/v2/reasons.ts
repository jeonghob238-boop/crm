/**
 * V2 추천이유 생성.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2_PublicAPI_Mobile.md §10.6
 *
 * "추천이유는 생성형 AI 없이 규칙 기반 템플릿으로 먼저 구현한다."
 * "최대 3개"를 넘기지 않는다.
 *
 * 명세의 예시 두 개가 목표 형태다.
 *   개업 9일째 · 치과 업종 · 오늘 경로에서 6분 추가
 *   인허가 24일째 · 보습학원 · 전화번호 없음, 바로 방문 추천
 *
 * 두 번째 예시가 중요하다. "전화번호 없음"이 **단점이 아니라 방문을 권하는 근거**로
 * 표현된다 — §2.3의 방문 우선 원칙이 문구에까지 반영되어야 한다.
 */

import type { StartDateBasis } from "@/features/public-data/classify-new"

import type { RecommendationReasonV2 } from "./types"

export interface GenerateReasonsInputV2 {
  ageDays: number | null
  startDateBasis: StartDateBasis
  matchedCategory: string | null
  industryName: string
  hasPhone: boolean
  /** 경로가 확정된 뒤에만 채워진다(§10.4 경로단계). 없으면 동선 문구를 만들지 않는다. */
  addedTravelMinutes: number | null
  inSelectedRegion: boolean
  sigungu: string | null
}

const MAX_REASONS = 3

export function generateReasonsV2(input: GenerateReasonsInputV2): RecommendationReasonV2[] {
  const reasons: RecommendationReasonV2[] = []

  const freshness = freshnessLabel(input)
  if (freshness) reasons.push({ label: freshness })

  const industry = industryLabel(input)
  if (industry) reasons.push({ label: industry })

  // 세 번째 자리는 실제로 행동을 바꾸는 정보에 준다.
  // 우선순위: 확정된 동선 정보 > 전화 없음(=바로 방문) > 선택지역 일치
  const closing = closingLabel(input)
  if (closing) reasons.push({ label: closing })

  return reasons.slice(0, MAX_REASONS)
}

/**
 * 경과일 문구. §8.2의 기준일 근거를 문구에 드러낸다.
 * 개업일이면 "개업 N일째", 인허가일이면 "인허가 N일째"로 달리 쓴다 —
 * 사용자가 근거의 확실성을 알아야 방문 우선순위를 스스로 판단할 수 있다.
 */
function freshnessLabel(input: GenerateReasonsInputV2): string | null {
  if (input.ageDays === null || input.startDateBasis === "UNKNOWN") return null

  const noun = input.startDateBasis === "OPENED_AT" ? "개업" : "인허가"

  if (input.ageDays === 0) return `오늘 ${noun}`
  return `${noun} ${input.ageDays}일째`
}

function industryLabel(input: GenerateReasonsInputV2): string | null {
  const industry = input.industryName.trim()
  if (industry !== "") return `${industry} 업종`
  if (input.matchedCategory) return `${input.matchedCategory} 업종`
  return null
}

function closingLabel(input: GenerateReasonsInputV2): string | null {
  if (input.addedTravelMinutes !== null) {
    return `오늘 경로에서 ${input.addedTravelMinutes}분 추가`
  }

  // §10.6 두 번째 예시. 전화번호가 없다는 사실을 방문 권유로 뒤집어 표현한다.
  if (!input.hasPhone) {
    return "전화번호 없음, 바로 방문 추천"
  }

  if (input.inSelectedRegion && input.sigungu) {
    return `선택지역 ${input.sigungu} 소재`
  }

  return null
}

/** 화면·알림에 한 줄로 넣을 때 쓰는 형태. §10.6 예시가 가운뎃점으로 잇는다. */
export function formatReasonsV2(reasons: readonly RecommendationReasonV2[]): string {
  return reasons.map((reason) => reason.label).join(" · ")
}
