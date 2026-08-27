/**
 * 방문결과와 그에 따른 리드 상태 전이.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md §13.4, §15
 *
 * 순수함수다. "이 버튼을 누르면 업체가 어떻게 되는가"를 한곳에 모아 두는 것이 목적이다.
 * 흩어져 있으면 화면마다 다르게 처리되어, 같은 `거절`이 어디서는 LOST가 되고
 * 어디서는 그대로 남는 일이 생긴다.
 *
 * V1 PRODUCT_SPEC.md 5장의 원칙을 지킨다: **활동 기록과 리드 상태는 분리한다.**
 * 방문 한 번이 계약단계까지 자동으로 밀어올리지 않는다.
 */

import type { LeadStatus } from "@/types/domain"

export type VisitOutcome =
  | "INTERESTED"
  | "QUOTE_REQUESTED"
  | "REVISIT_REQUIRED"
  | "ABSENT"
  | "REJECTED"
  | "CLOSED_CONFIRMED"
  | "ADDRESS_ERROR"
  | "DO_NOT_VISIT"

export type OutcomeEffect = {
  /** null이면 리드 상태를 바꾸지 않는다. 부재처럼 아직 판단할 수 없는 결과가 그렇다. */
  leadStatus: LeadStatus | null
  /** §13.5: 되돌리기 어려운 행동은 확인창을 띄운다. */
  requiresConfirmation: boolean
  /** 이후 모든 연락·방문 목록에서 제외한다. */
  setDoNotCall: boolean
  /** 추천·동선에서 빼되 원본은 남긴다. */
  setExcluded: boolean
  excludedReason: string | null
  /** 주소가 틀려 사람이 고쳐야 하는 경우. */
  flagAddressReview: boolean
  /** 다음 연락일 입력을 기본으로 열어둘지. */
  suggestsFollowUp: boolean
}

const EFFECTS: Record<VisitOutcome, OutcomeEffect> = {
  INTERESTED: {
    leadStatus: "INTERESTED",
    requiresConfirmation: false,
    setDoNotCall: false,
    setExcluded: false,
    excludedReason: null,
    flagAddressReview: false,
    suggestsFollowUp: true,
  },

  // 견적을 "요청받은" 상태다. 아직 보내지 않았으므로 QUOTE_SENT로 올리지 않는다.
  // 견적 발송은 별도 행동이고, 방문 한 번이 단계를 두 칸 밀면 안 된다(§15).
  QUOTE_REQUESTED: {
    leadStatus: "INTERESTED",
    requiresConfirmation: false,
    setDoNotCall: false,
    setExcluded: false,
    excludedReason: null,
    flagAddressReview: false,
    suggestsFollowUp: true,
  },

  REVISIT_REQUIRED: {
    leadStatus: "HOLD",
    requiresConfirmation: false,
    setDoNotCall: false,
    setExcluded: false,
    excludedReason: null,
    flagAddressReview: false,
    suggestsFollowUp: true,
  },

  // 부재는 업체에 대한 판단이 아니다. 상태를 바꾸면 "가봤더니 없더라"가
  // "관심 없음"으로 기록되어 다음 담당자가 잘못 판단한다.
  ABSENT: {
    leadStatus: null,
    requiresConfirmation: false,
    setDoNotCall: false,
    setExcluded: false,
    excludedReason: null,
    flagAddressReview: false,
    suggestsFollowUp: true,
  },

  REJECTED: {
    leadStatus: "LOST",
    requiresConfirmation: false,
    setDoNotCall: false,
    setExcluded: false,
    excludedReason: null,
    flagAddressReview: false,
    suggestsFollowUp: false,
  },

  // §13.5: 폐업확인은 확인창을 띄운다. 잘못 누르면 멀쩡한 업체가 목록에서 사라진다.
  CLOSED_CONFIRMED: {
    leadStatus: "LOST",
    requiresConfirmation: true,
    setDoNotCall: false,
    setExcluded: true,
    excludedReason: "CLOSED_CONFIRMED",
    flagAddressReview: false,
    suggestsFollowUp: false,
  },

  // 주소가 틀린 것이지 업체가 나쁜 게 아니다. 상태를 내리지 않고 검토 대상으로만 표시한다.
  ADDRESS_ERROR: {
    leadStatus: null,
    requiresConfirmation: false,
    setDoNotCall: false,
    setExcluded: false,
    excludedReason: null,
    flagAddressReview: true,
    suggestsFollowUp: false,
  },

  // §13.5: 방문금지도 확인창 대상이다. 되돌리려면 관리자가 손대야 한다.
  DO_NOT_VISIT: {
    leadStatus: "DO_NOT_CALL",
    requiresConfirmation: true,
    setDoNotCall: true,
    setExcluded: true,
    excludedReason: "DO_NOT_VISIT",
    flagAddressReview: false,
    suggestsFollowUp: false,
  },
}

export function effectOf(outcome: VisitOutcome): OutcomeEffect {
  return EFFECTS[outcome]
}

/** 화면 표시명. 색만으로 구분하지 않도록 항상 글자를 함께 쓴다(§13.5). */
export const OUTCOME_LABEL: Record<VisitOutcome, string> = {
  INTERESTED: "관심",
  QUOTE_REQUESTED: "견적요청",
  REVISIT_REQUIRED: "재방문",
  ABSENT: "부재",
  REJECTED: "거절",
  CLOSED_CONFIRMED: "폐업확인",
  ADDRESS_ERROR: "주소오류",
  DO_NOT_VISIT: "방문금지",
}

/**
 * §13.4: "도착 후 최대 두 번의 터치로 저장한다."
 * 자주 쓰는 결과를 앞에 두고, 되돌리기 어려운 것을 뒤로 보낸다.
 */
export const OUTCOME_ORDER: VisitOutcome[] = [
  "INTERESTED",
  "QUOTE_REQUESTED",
  "REVISIT_REQUIRED",
  "ABSENT",
  "REJECTED",
  "ADDRESS_ERROR",
  "CLOSED_CONFIRMED",
  "DO_NOT_VISIT",
]

/** 적합도 1~5를 §16.15의 fit 등급으로 바꾼다. */
export function fitFromRating(rating: number): "HIGH" | "MEDIUM" | "LOW" {
  if (rating >= 4) return "HIGH"
  if (rating >= 3) return "MEDIUM"
  return "LOW"
}
