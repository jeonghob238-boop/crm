import { describe, expect, it } from "vitest"

import { scoreBusiness, shouldRecalculateScore } from "@/features/recommendation/score-business"
import { makeBusiness, TEST_RULES } from "./fixtures"

const NOW = new Date("2026-08-26T00:00:00Z")

/** PRODUCT_SPEC.md 21.1 필수 테스트 시나리오 1~7. */
describe("scoreBusiness — PRODUCT_SPEC.md 21.1 필수 시나리오", () => {
  it("1. 일반음식점은 0점·제외다", () => {
    const result = scoreBusiness(makeBusiness({ industryName: "일반음식점" }), {
      rules: TEST_RULES,
      now: NOW,
    })
    expect(result.score).toBe(0)
    expect(result.grade).toBe("EXCLUDED")
    expect(result.excludedByKeyword).toBe("일반음식점")
  })

  it("2. 신규 치과는 A등급이다", () => {
    const result = scoreBusiness(
      makeBusiness({ industryName: "치과", openedAt: "2026-08-20" }),
      { rules: TEST_RULES, now: NOW }
    )
    expect(result.grade).toBe("A")
    expect(result.score).toBeGreaterThanOrEqual(85)
  })

  it("3. 개업 3년 이상 업체는 최신성 점수를 거의 받지 못한다", () => {
    const fresh = scoreBusiness(makeBusiness({ openedAt: "2026-08-20" }), {
      rules: TEST_RULES,
      now: NOW,
    })
    const old = scoreBusiness(makeBusiness({ openedAt: "2020-01-01" }), {
      rules: TEST_RULES,
      now: NOW,
    })
    expect(old.breakdown.freshnessScore).toBe(0)
    expect(old.score).toBeLessThan(fresh.score)
  })

  it("4. 전화번호가 없으면 연락 가능성 점수를 받지 않는다", () => {
    const result = scoreBusiness(makeBusiness({ phoneNormalized: null }), {
      rules: TEST_RULES,
      now: NOW,
    })
    expect(result.breakdown.contactScore).toBe(0)
  })

  it("5. 주소가 불완전해도 업체를 버리지 않고 주소품질 점수만 낮춘다", () => {
    const result = scoreBusiness(makeBusiness({ city: null, isRoadAddress: false }), {
      rules: TEST_RULES,
      now: NOW,
    })
    expect(result.grade).not.toBe("EXCLUDED")
    expect(result.breakdown.addressScore).toBe(0)
  })

  it("6. 수동 포함은 자동 제외보다 우선한다(shouldRecalculateScore가 재채점을 막는다)", () => {
    // 자동으로는 제외될 업종이라도, manual_override=true면 재평가 대상에서 제외해
    // 관리자가 이미 설정해 둔 grade/score를 덮어쓰지 않는다.
    expect(shouldRecalculateScore(true)).toBe(false)
    expect(shouldRecalculateScore(false)).toBe(true)
  })

  it("7. 수동 제외는 높은 점수보다 우선한다(같은 메커니즘 — 재채점 자체를 하지 않음)", () => {
    // 자동 채점하면 A등급이 나올 업체라도, manual_override=true면 재평가에서 제외되어
    // 관리자가 지정한 EXCLUDED 상태가 유지된다. 재채점을 안 하는 것 자체가 보장 메커니즘이다.
    const wouldBeExcellent = scoreBusiness(makeBusiness(), { rules: TEST_RULES, now: NOW })
    expect(wouldBeExcellent.grade).toBe("A")
    expect(shouldRecalculateScore(true)).toBe(false)
  })
})

describe("scoreBusiness — 추가 동작", () => {
  it("포함 키워드가 여러 개 매칭되면 가장 높은 업종점수를 쓴다", () => {
    // "치과"(40점)와 "학원"(36점) 키워드가 모두 포함된 애매한 업종명이어도 더 높은 점수를 쓴다.
    const result = scoreBusiness(makeBusiness({ industryName: "치과의료학원" }), {
      rules: TEST_RULES,
      now: NOW,
    })
    expect(result.breakdown.industryScore).toBe(40)
  })

  it("어떤 포함 키워드에도 매칭되지 않으면 업종점수 0이지만 제외되지는 않는다", () => {
    const result = scoreBusiness(makeBusiness({ industryName: "보건지소" }), {
      rules: TEST_RULES,
      now: NOW,
    })
    expect(result.excludedByKeyword).toBeNull()
    expect(result.breakdown.industryScore).toBe(0)
  })

  it("영업상태가 폐업이면 업종 매칭과 무관하게 제외한다", () => {
    const result = scoreBusiness(makeBusiness({ sourceStatus: "폐업" }), {
      rules: TEST_RULES,
      now: NOW,
    })
    expect(result.grade).toBe("EXCLUDED")
    expect(result.excludedByKeyword).toBe("폐업")
  })

  it("추천이유는 2~4개다(제외 대상 제외)", () => {
    const result = scoreBusiness(makeBusiness(), { rules: TEST_RULES, now: NOW })
    expect(result.reasons.length).toBeGreaterThanOrEqual(2)
    expect(result.reasons.length).toBeLessThanOrEqual(4)
  })

  it("포털 등록일 소스는 추천이유에 출처를 명시한다(CLAUDE.md 보정)", () => {
    const result = scoreBusiness(
      makeBusiness({ openedAt: "2026-08-20", openedAtSource: "PORTAL_REGISTERED_AT" }),
      { rules: TEST_RULES, now: NOW }
    )
    expect(result.reasons.some((r) => r.label.includes("포털 등록일 기준"))).toBe(true)
  })

  it("제외된 업체는 추천이유가 비어 있다", () => {
    const result = scoreBusiness(makeBusiness({ industryName: "일반음식점" }), {
      rules: TEST_RULES,
      now: NOW,
    })
    expect(result.reasons).toEqual([])
  })
})
