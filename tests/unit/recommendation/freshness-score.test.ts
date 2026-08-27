import { describe, expect, it } from "vitest"

import { calculateFreshnessScore } from "@/features/recommendation/freshness-score"

const NOW = new Date("2026-08-26T00:00:00Z")

function daysAgo(days: number): string {
  const date = new Date(NOW.getTime() - days * 86400000)
  return date.toISOString().slice(0, 10)
}

describe("calculateFreshnessScore", () => {
  it("정확히 30일 경과는 25점(경계값 포함)", () => {
    expect(calculateFreshnessScore(daysAgo(30), NOW)).toBe(25)
  })

  it("31일 경과부터는 21점 구간으로 내려간다", () => {
    expect(calculateFreshnessScore(daysAgo(31), NOW)).toBe(21)
  })

  it("정확히 90일 경과는 21점", () => {
    expect(calculateFreshnessScore(daysAgo(90), NOW)).toBe(21)
  })

  it("91일 경과부터는 17점 구간", () => {
    expect(calculateFreshnessScore(daysAgo(91), NOW)).toBe(17)
  })

  it("정확히 180일 경과는 17점", () => {
    expect(calculateFreshnessScore(daysAgo(180), NOW)).toBe(17)
  })

  it("181일 경과부터는 11점 구간", () => {
    expect(calculateFreshnessScore(daysAgo(181), NOW)).toBe(11)
  })

  it("정확히 365일(1년) 경과는 11점", () => {
    expect(calculateFreshnessScore(daysAgo(365), NOW)).toBe(11)
  })

  it("366일 경과부터는 4점 구간", () => {
    expect(calculateFreshnessScore(daysAgo(366), NOW)).toBe(4)
  })

  it("정확히 1095일(3년) 경과는 4점", () => {
    expect(calculateFreshnessScore(daysAgo(1095), NOW)).toBe(4)
  })

  it("1096일 경과부터는 0점 — 개업 3년 이상은 최신성 점수를 거의 받지 못한다(21.1 시나리오 3)", () => {
    expect(calculateFreshnessScore(daysAgo(1096), NOW)).toBe(0)
  })

  it("오늘 개업(0일 경과)은 25점", () => {
    expect(calculateFreshnessScore(daysAgo(0), NOW)).toBe(25)
  })

  it("개업일이 없으면 0점", () => {
    expect(calculateFreshnessScore(null, NOW)).toBe(0)
  })
})
