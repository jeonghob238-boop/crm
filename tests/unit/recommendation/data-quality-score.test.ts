import { describe, expect, it } from "vitest"

import { calculateDataQualityScore } from "@/features/recommendation/data-quality-score"

describe("calculateDataQualityScore", () => {
  it("사업자번호가 없는 QDB 소스도 나머지 3항목이 충족되면 4점(구조적으로 불리하지 않음)", () => {
    const score = calculateDataQualityScore({
      isNameMasked: false,
      industryName: "치과",
      openedAt: "2026-01-01",
      businessNo: null,
    })
    expect(score).toBe(4)
  })

  it("4항목 모두 충족하면 만점 5점", () => {
    const score = calculateDataQualityScore({
      isNameMasked: false,
      industryName: "치과",
      openedAt: "2026-01-01",
      businessNo: "123-45-67890",
    })
    expect(score).toBe(5)
  })

  it("이름이 마스킹되면 감점된다", () => {
    const score = calculateDataQualityScore({
      isNameMasked: true,
      industryName: "치과",
      openedAt: "2026-01-01",
      businessNo: "123-45-67890",
    })
    expect(score).toBe(4)
  })
})
