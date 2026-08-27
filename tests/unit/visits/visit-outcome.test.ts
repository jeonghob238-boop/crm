import { describe, expect, it } from "vitest"

import {
  effectOf,
  fitFromRating,
  OUTCOME_LABEL,
  OUTCOME_ORDER,
  type VisitOutcome,
} from "@/features/visits/visit-outcome"

const ALL: VisitOutcome[] = [
  "INTERESTED", "QUOTE_REQUESTED", "REVISIT_REQUIRED", "ABSENT",
  "REJECTED", "CLOSED_CONFIRMED", "ADDRESS_ERROR", "DO_NOT_VISIT",
]

describe("§13.4 8가지 결과를 모두 다룬다", () => {
  it("모든 결과에 효과가 정의돼 있다", () => {
    for (const outcome of ALL) {
      expect(effectOf(outcome)).toBeDefined()
    }
  })

  it("모든 결과에 한글 표시명이 있다", () => {
    // §13.5: 색만으로 상태를 구분하지 않는다.
    for (const outcome of ALL) {
      expect(OUTCOME_LABEL[outcome]).toBeTruthy()
    }
  })

  it("버튼 순서에 8개가 빠짐없이 들어 있다", () => {
    expect([...OUTCOME_ORDER].sort()).toEqual([...ALL].sort())
  })

  it("되돌리기 어려운 결과를 뒤쪽에 둔다", () => {
    // 이동 중 오조작을 줄인다(§13.5).
    expect(OUTCOME_ORDER.indexOf("DO_NOT_VISIT")).toBeGreaterThan(OUTCOME_ORDER.indexOf("INTERESTED"))
    expect(OUTCOME_ORDER.indexOf("CLOSED_CONFIRMED")).toBeGreaterThan(OUTCOME_ORDER.indexOf("ABSENT"))
  })
})

describe("§13.5 위험 행동은 확인창을 요구한다", () => {
  it("방문금지와 폐업확인만 확인창을 띄운다", () => {
    expect(effectOf("DO_NOT_VISIT").requiresConfirmation).toBe(true)
    expect(effectOf("CLOSED_CONFIRMED").requiresConfirmation).toBe(true)

    for (const outcome of ["INTERESTED", "ABSENT", "REJECTED", "REVISIT_REQUIRED"] as VisitOutcome[]) {
      expect(effectOf(outcome).requiresConfirmation).toBe(false)
    }
  })
})

describe("리드 상태 전이", () => {
  it("부재는 상태를 바꾸지 않는다", () => {
    // "가봤더니 없더라"가 "관심 없음"으로 기록되면 다음 담당자가 잘못 판단한다.
    expect(effectOf("ABSENT").leadStatus).toBeNull()
  })

  it("주소오류도 상태를 바꾸지 않고 검토만 표시한다", () => {
    // 주소가 틀린 것이지 업체가 나쁜 게 아니다.
    const effect = effectOf("ADDRESS_ERROR")

    expect(effect.leadStatus).toBeNull()
    expect(effect.flagAddressReview).toBe(true)
    expect(effect.setExcluded).toBe(false)
  })

  it("견적요청이 단계를 두 칸 밀지 않는다", () => {
    // 견적을 '요청받은' 것이지 '보낸' 것이 아니다. QUOTE_SENT로 올리면
    // 보내지도 않은 견적이 발송된 것으로 집계된다(§15).
    expect(effectOf("QUOTE_REQUESTED").leadStatus).toBe("INTERESTED")
    expect(effectOf("QUOTE_REQUESTED").leadStatus).not.toBe("QUOTE_SENT")
  })

  it("관심은 INTERESTED로 올린다", () => {
    expect(effectOf("INTERESTED").leadStatus).toBe("INTERESTED")
  })

  it("거절은 LOST지만 수신거부는 아니다", () => {
    // 거절과 방문금지는 다르다. 거절은 나중에 다시 시도할 수 있다.
    const effect = effectOf("REJECTED")

    expect(effect.leadStatus).toBe("LOST")
    expect(effect.setDoNotCall).toBe(false)
    expect(effect.setExcluded).toBe(false)
  })

  it("방문금지는 수신거부까지 건다", () => {
    const effect = effectOf("DO_NOT_VISIT")

    expect(effect.leadStatus).toBe("DO_NOT_CALL")
    expect(effect.setDoNotCall).toBe(true)
    expect(effect.setExcluded).toBe(true)
    expect(effect.excludedReason).toBe("DO_NOT_VISIT")
  })

  it("폐업확인은 제외하되 수신거부는 걸지 않는다", () => {
    // 폐업은 업체 사정이지 연락 거부 의사가 아니다.
    const effect = effectOf("CLOSED_CONFIRMED")

    expect(effect.setExcluded).toBe(true)
    expect(effect.setDoNotCall).toBe(false)
  })
})

describe("후속 조치 제안", () => {
  it("다시 연락할 여지가 있는 결과만 다음 연락일을 제안한다", () => {
    for (const outcome of ["INTERESTED", "QUOTE_REQUESTED", "REVISIT_REQUIRED", "ABSENT"] as VisitOutcome[]) {
      expect(effectOf(outcome).suggestsFollowUp).toBe(true)
    }
    for (const outcome of ["REJECTED", "CLOSED_CONFIRMED", "DO_NOT_VISIT"] as VisitOutcome[]) {
      expect(effectOf(outcome).suggestsFollowUp).toBe(false)
    }
  })
})

describe("현장 적합도 (§16.15)", () => {
  it("1~5를 fit 등급으로 바꾼다", () => {
    expect(fitFromRating(5)).toBe("HIGH")
    expect(fitFromRating(4)).toBe("HIGH")
    expect(fitFromRating(3)).toBe("MEDIUM")
    expect(fitFromRating(2)).toBe("LOW")
    expect(fitFromRating(1)).toBe("LOW")
  })
})
