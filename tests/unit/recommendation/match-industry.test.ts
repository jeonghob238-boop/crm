import { describe, expect, it } from "vitest"

import { matchIndustry } from "@/features/recommendation/match-industry"
import { TEST_RULES } from "./fixtures"

describe("matchIndustry", () => {
  it("제외 키워드가 매칭되면 포함 키워드보다 우선한다", () => {
    const result = matchIndustry("카페", TEST_RULES)
    expect(result.excludedByKeyword).toBe("카페")
    expect(result.matchedCategory).toBeNull()
  })

  it("포함 키워드가 매칭되면 카테고리와 점수를 반환한다", () => {
    const result = matchIndustry("동네치과의원", TEST_RULES)
    expect(result.matchedCategory).toBe("의료")
    expect(result.industryScore).toBe(40)
  })

  it("비활성 규칙은 매칭에서 제외된다", () => {
    const result = matchIndustry("치과", [
      { ruleType: "INCLUDE", category: "의료", keyword: "치과", scoreValue: 40, isActive: false },
    ])
    expect(result.matchedCategory).toBeNull()
    expect(result.industryScore).toBe(0)
  })

  it("아무 키워드도 매칭되지 않으면 제외도 포함도 아니다", () => {
    const result = matchIndustry("보건지소", TEST_RULES)
    expect(result.excludedByKeyword).toBeNull()
    expect(result.matchedCategory).toBeNull()
  })
})
