import { describe, expect, it } from "vitest"

import { calculateGrade } from "@/features/recommendation/grade"

describe("calculateGrade", () => {
  it.each([
    [100, "A"],
    [85, "A"],
    [84, "B"],
    [70, "B"],
    [69, "C"],
    [55, "C"],
    [54, "EXCLUDED"],
    [0, "EXCLUDED"],
  ] as const)("점수 %i는 %s 등급이다", (score, expected) => {
    expect(calculateGrade(score)).toBe(expected)
  })
})
