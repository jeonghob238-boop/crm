import { describe, expect, it } from "vitest"

import {
  calculateGradeV2,
  isVisibleByDefault,
  isVisibleByDefaultV2,
} from "@/features/recommendation/v2/grade"
import { scoreBusinessV2 } from "@/features/recommendation/v2/score-business"
import { MAX_SCORE_V2, SCORE_WEIGHTS_V2, type ScorableBusinessV2 } from "@/features/recommendation/v2/types"
import type { RecommendationRule } from "@/features/recommendation/types"

const NOW = new Date("2026-08-27T09:00:00.000Z")

function daysAgo(n: number): string {
  return new Date(Date.UTC(2026, 7, 27) - n * 86_400_000).toISOString().slice(0, 10)
}

/** V1 seed와 같은 40점 척도. 실제 DB에서 읽어오는 형태 그대로다. */
const RULES: RecommendationRule[] = [
  { ruleType: "INCLUDE", category: "의료", keyword: "치과", scoreValue: 40, isActive: true },
  { ruleType: "INCLUDE", category: "의료", keyword: "의원", scoreValue: 40, isActive: true },
  { ruleType: "INCLUDE", category: "약국", keyword: "약국", scoreValue: 38, isActive: true },
  { ruleType: "INCLUDE", category: "교육", keyword: "학원", scoreValue: 36, isActive: true },
  { ruleType: "INCLUDE", category: "운동", keyword: "필라테스", scoreValue: 34, isActive: true },
  { ruleType: "INCLUDE", category: "뷰티", keyword: "피부관리", scoreValue: 32, isActive: true },
  { ruleType: "EXCLUDE", category: "음식", keyword: "일반음식점", scoreValue: 0, isActive: true },
  { ruleType: "EXCLUDE", category: "주점", keyword: "유흥", scoreValue: 0, isActive: true },
]

function business(overrides: Partial<ScorableBusinessV2> = {}): ScorableBusinessV2 {
  return {
    industryName: "치과의원",
    businessStartDate: daysAgo(9),
    startDateConfidence: "HIGH",
    operationStatus: "OPEN",
    publicPhone: "0212345678",
    normalizedAddress: "경기 부천시 원미구 상동로 100",
    sigungu: "부천원미구",
    latitude: 37.5,
    longitude: 126.78,
    coordinateSource: "SOURCE_PROVIDED",
    sourceCode: "HIRA_HOSPITAL",
    hasDuplicateWarning: false,
    doNotVisit: false,
    ...overrides,
  }
}

const OPTS = { rules: RULES, now: NOW, selectedSigungu: ["부천원미구"] }

describe("배점 모델 (V2 §10.1)", () => {
  it("여섯 항목의 최대치 합이 정확히 100이다", () => {
    const total = Object.values(SCORE_WEIGHTS_V2).reduce((a, b) => a + b, 0)
    expect(total).toBe(MAX_SCORE_V2)
  })

  it("어떤 업체도 100점을 넘지 않는다", () => {
    const result = scoreBusinessV2(business({ businessStartDate: daysAgo(0) }), OPTS)
    expect(result.score).toBeLessThanOrEqual(MAX_SCORE_V2)
  })

  it("각 항목이 자기 배점 상한을 넘지 않는다", () => {
    const { breakdown } = scoreBusinessV2(business({ businessStartDate: daysAgo(0) }), OPTS)

    expect(breakdown.freshnessScore).toBeLessThanOrEqual(SCORE_WEIGHTS_V2.freshness)
    expect(breakdown.industryScore).toBeLessThanOrEqual(SCORE_WEIGHTS_V2.industry)
    expect(breakdown.proximityScore).toBeLessThanOrEqual(SCORE_WEIGHTS_V2.proximity)
    expect(breakdown.addressScore).toBeLessThanOrEqual(SCORE_WEIGHTS_V2.address)
    expect(breakdown.contactScore).toBeLessThanOrEqual(SCORE_WEIGHTS_V2.contact)
    expect(breakdown.sourceQualityScore).toBeLessThanOrEqual(SCORE_WEIGHTS_V2.sourceQuality)
  })
})

describe("업종 점수 환산이 §10.3 밴드에 들어간다", () => {
  const cases: [string, number, number][] = [
    // [업종명, 최소, 최대] — §10.3의 밴드
    ["치과의원", 26, 30], // 의료 핵심
    ["온누리약국", 26, 30], // 약국도 핵심 취급
    ["대치보습학원", 26, 30], // 교육 핵심
    ["필라테스스튜디오", 22, 28], // 운동
    ["에스테틱피부관리", 22, 28], // 뷰티
  ]

  for (const [industryName, min, max] of cases) {
    it(`${industryName}: ${min}~${max}`, () => {
      const { breakdown } = scoreBusinessV2(business({ industryName }), OPTS)
      expect(breakdown.industryScore).toBeGreaterThanOrEqual(min)
      expect(breakdown.industryScore).toBeLessThanOrEqual(max)
    })
  }

  it("규칙에 없는 업종은 업종점수 0이다", () => {
    const { breakdown } = scoreBusinessV2(business({ industryName: "알수없는업종" }), OPTS)
    expect(breakdown.industryScore).toBe(0)
  })
})

describe("신규성 점수 (V2 §10.2)", () => {
  const cases: [number, number][] = [
    [0, 35],
    [14, 35],
    [15, 30],
    [30, 30],
    [31, 23],
    [60, 23],
    [61, 17],
    [90, 17],
    [91, 8],
    [180, 8],
    [181, 0],
  ]

  for (const [age, expected] of cases) {
    it(`${age}일 경과 → ${expected}점 (신뢰도 HIGH)`, () => {
      const { breakdown } = scoreBusinessV2(
        business({ businessStartDate: daysAgo(age), startDateConfidence: "HIGH" }),
        OPTS,
      )
      expect(breakdown.freshnessScore).toBe(expected)
    })
  }

  it("MEDIUM 신뢰도는 10% 깎인다", () => {
    // 인허가일만 있는 업체는 개업일이 확실한 업체보다 뒤에 서야 한다.
    const { breakdown } = scoreBusinessV2(
      business({ businessStartDate: daysAgo(9), startDateConfidence: "MEDIUM" }),
      OPTS,
    )
    expect(breakdown.freshnessScore).toBe(Math.round(35 * 0.9))
  })

  it("LOW 신뢰도는 40% 깎인다", () => {
    const { breakdown } = scoreBusinessV2(
      business({ businessStartDate: daysAgo(9), startDateConfidence: "LOW" }),
      OPTS,
    )
    expect(breakdown.freshnessScore).toBe(Math.round(35 * 0.6))
  })

  it("기준일이 없으면 0점이다", () => {
    const { breakdown } = scoreBusinessV2(business({ businessStartDate: null }), OPTS)
    expect(breakdown.freshnessScore).toBe(0)
  })
})

/** §10.5 마지막 문장을 직접 검증한다. V2의 방문 우선 원칙이 점수로 성립하는지의 핵심. */
describe("전화번호가 없어도 A급이 가능하다 (V2 §10.5)", () => {
  it("신규성과 업종이 좋으면 전화 없이도 A 이상이다", () => {
    const result = scoreBusinessV2(
      business({ publicPhone: null, businessStartDate: daysAgo(9), industryName: "치과의원" }),
      OPTS,
    )

    expect(result.breakdown.contactScore).toBe(0)
    expect(["A_PLUS", "A"]).toContain(result.grade)
  })

  it("전화 없음이 제외 사유가 아니다 (V2 §9.4)", () => {
    const result = scoreBusinessV2(business({ publicPhone: null }), OPTS)
    expect(result.excluded).toBe(false)
  })

  it("전화가 없으면 추천이유가 바로 방문을 권한다 (V2 §10.6)", () => {
    const result = scoreBusinessV2(business({ publicPhone: null }), OPTS)
    const labels = result.reasons.map((r) => r.label)
    expect(labels).toContain("전화번호 없음, 바로 방문 추천")
  })

  it("전화 유무 차이는 5점을 넘지 않는다", () => {
    const withPhone = scoreBusinessV2(business(), OPTS).score
    const without = scoreBusinessV2(business({ publicPhone: null }), OPTS).score
    expect(withPhone - without).toBeLessThanOrEqual(SCORE_WEIGHTS_V2.contact)
  })
})

describe("제외 판정 (V2 §9.3)", () => {
  it("일반음식점은 점수계산 전에 제외된다", () => {
    const result = scoreBusinessV2(business({ industryName: "일반음식점" }), OPTS)

    expect(result.excluded).toBe(true)
    expect(result.grade).toBe("EXCLUDED")
    expect(result.score).toBe(0)
    expect(result.excludedReason).toBe("KEYWORD")
    // 사유를 남겨 원본을 보존할 수 있게 한다.
    expect(result.excludedByKeyword).toBe("일반음식점")
  })

  it("유흥업종도 제외된다", () => {
    expect(scoreBusinessV2(business({ industryName: "유흥주점" }), OPTS).excluded).toBe(true)
  })

  it("폐업·휴업은 제외된다", () => {
    expect(scoreBusinessV2(business({ operationStatus: "CLOSED" }), OPTS).excludedReason).toBe(
      "NOT_OPERATING",
    )
    expect(scoreBusinessV2(business({ operationStatus: "SUSPENDED" }), OPTS).excludedReason).toBe(
      "NOT_OPERATING",
    )
  })

  it("방문금지는 점수와 무관하게 우선한다", () => {
    // 만점짜리 업체라도 사용자가 배제했으면 동선에 넣지 않는다.
    const result = scoreBusinessV2(
      business({ doNotVisit: true, businessStartDate: daysAgo(1) }),
      OPTS,
    )
    expect(result.excludedReason).toBe("DO_NOT_VISIT")
    expect(result.score).toBe(0)
  })

  it("주소도 좌표도 없으면 제외된다", () => {
    const result = scoreBusinessV2(
      business({ normalizedAddress: null, latitude: null, longitude: null }),
      OPTS,
    )
    expect(result.excludedReason).toBe("ADDRESS_UNKNOWN")
  })

  it("주소가 없어도 좌표가 있으면 버리지 않는다", () => {
    const result = scoreBusinessV2(business({ normalizedAddress: null }), OPTS)
    expect(result.excluded).toBe(false)
  })

  it("미용실을 통째로 제외하지 않는다 (V2 §9.4 조건부)", () => {
    const result = scoreBusinessV2(business({ industryName: "에스테틱피부관리" }), OPTS)
    expect(result.excluded).toBe(false)
    expect(result.breakdown.industryScore).toBeGreaterThan(0)
  })
})

describe("등급 경계 (V2 §10.5)", () => {
  const cases: [number, string][] = [
    [100, "A_PLUS"],
    [85, "A_PLUS"],
    [84, "A"],
    [70, "A"],
    [69, "B"],
    [55, "B"],
    [54, "C"],
    [40, "C"],
    [39, "D"],
    [0, "D"],
  ]

  for (const [score, grade] of cases) {
    it(`${score}점 → ${grade}`, () => {
      expect(calculateGradeV2(score)).toBe(grade)
    })
  }

  it("C·D는 기본 화면에서 숨긴다", () => {
    expect(isVisibleByDefault("A_PLUS")).toBe(true)
    expect(isVisibleByDefault("B")).toBe(true)
    expect(isVisibleByDefault("C")).toBe(false)
    expect(isVisibleByDefault("D")).toBe(false)
    expect(isVisibleByDefault("EXCLUDED")).toBe(false)
  })
})

describe("동선 적합도 (V2 §10.4 검색단계)", () => {
  it("선택지역 안이고 좌표가 있으면 만점이다", () => {
    const { breakdown } = scoreBusinessV2(business(), OPTS)
    expect(breakdown.proximityScore).toBe(SCORE_WEIGHTS_V2.proximity)
  })

  it("선택지역 밖이면 0점이다", () => {
    const { breakdown } = scoreBusinessV2(business({ sigungu: "대구수성구" }), OPTS)
    expect(breakdown.proximityScore).toBe(0)
  })

  it("좌표가 없으면 만점을 주지 않는다", () => {
    // 동선에 넣을 수 없는 업체다.
    const { breakdown } = scoreBusinessV2(business({ latitude: null, longitude: null }), OPTS)
    expect(breakdown.proximityScore).toBeLessThan(SCORE_WEIGHTS_V2.proximity)
  })

  it("지역을 고르지 않으면 모두에게 중간값을 준다", () => {
    // 0점을 주면 등급 분포가 통째로 내려앉는다.
    const { breakdown } = scoreBusinessV2(business(), { rules: RULES, now: NOW })
    expect(breakdown.proximityScore).toBeGreaterThan(0)
    expect(breakdown.proximityScore).toBeLessThan(SCORE_WEIGHTS_V2.proximity)
  })
})

describe("추천이유 (V2 §10.6)", () => {
  it("최대 3개를 넘지 않는다", () => {
    const result = scoreBusinessV2(business(), { ...OPTS, addedTravelMinutes: 6 })
    expect(result.reasons.length).toBeLessThanOrEqual(3)
  })

  it("명세 예시 형태를 만든다: 개업 9일째 · 치과의원 업종 · 오늘 경로에서 6분 추가", () => {
    const result = scoreBusinessV2(business(), { ...OPTS, addedTravelMinutes: 6 })
    const labels = result.reasons.map((r) => r.label)

    expect(labels[0]).toBe("개업 9일째")
    expect(labels[1]).toBe("치과의원 업종")
    expect(labels[2]).toBe("오늘 경로에서 6분 추가")
  })

  it("인허가일 기준이면 문구가 달라진다", () => {
    const result = scoreBusinessV2(
      business({ startDateConfidence: "MEDIUM", businessStartDate: daysAgo(24) }),
      OPTS,
    )
    expect(result.reasons[0].label).toBe("인허가 24일째")
  })

  it("제외된 업체에는 추천이유를 만들지 않는다", () => {
    expect(scoreBusinessV2(business({ industryName: "일반음식점" }), OPTS).reasons).toEqual([])
  })
})

describe("출처·데이터 품질", () => {
  it("공공 API 원본이 수동 업로드보다 높다", () => {
    const api = scoreBusinessV2(business({ sourceCode: "HIRA_HOSPITAL" }), OPTS)
    const manual = scoreBusinessV2(business({ sourceCode: "MANUAL" }), OPTS)
    expect(api.breakdown.sourceQualityScore).toBeGreaterThan(manual.breakdown.sourceQualityScore)
  })

  it("중복 경고가 있으면 점수가 깎인다", () => {
    const clean = scoreBusinessV2(business(), OPTS)
    const dup = scoreBusinessV2(business({ hasDuplicateWarning: true }), OPTS)
    expect(dup.breakdown.sourceQualityScore).toBeLessThan(clean.breakdown.sourceQualityScore)
  })

  it("소스가 직접 준 좌표가 지오코딩 추정보다 주소품질이 높다", () => {
    const provided = scoreBusinessV2(business({ coordinateSource: "SOURCE_PROVIDED" }), OPTS)
    const geocoded = scoreBusinessV2(business({ coordinateSource: "NAVER_GEOCODE" }), OPTS)
    expect(provided.breakdown.addressScore).toBeGreaterThan(geocoded.breakdown.addressScore)
  })
})

describe("현실적인 시나리오", () => {
  it("부천에 9일 전 개업한 치과는 A+ 이다", () => {
    const result = scoreBusinessV2(business(), OPTS)
    expect(result.grade).toBe("A_PLUS")
  })

  it("3년 전 개업한 치과는 기본 화면에서 숨겨진다", () => {
    // 점수만으로는 숨길 수 없다. 신규성이 35점뿐이라 나머지가 완벽하면 65점(B등급)이 된다.
    // §8.3의 OLD 기본 숨김은 등급과 신규 구간을 함께 봐야 성립한다.
    const result = scoreBusinessV2(business({ businessStartDate: daysAgo(1100) }), OPTS)

    expect(result.breakdown.freshnessScore).toBe(0)
    expect(result.freshnessTier).toBe("OLD")
    expect(isVisibleByDefault(result.grade)).toBe(true) // 등급만 보면 B라 노출된다
    expect(isVisibleByDefaultV2({ grade: result.grade, freshnessTier: result.freshnessTier })).toBe(
      false,
    )
  })

  it("기준일을 모르는 업체는 신규목록과 분리한다 (V2 §8.2)", () => {
    const result = scoreBusinessV2(business({ businessStartDate: null }), OPTS)

    expect(result.freshnessTier).toBe("UNKNOWN")
    // 버리는 게 아니라 '발견 신규'로 따로 다룬다.
    expect(result.excluded).toBe(false)
    expect(isVisibleByDefaultV2({ grade: result.grade, freshnessTier: result.freshnessTier })).toBe(
      false,
    )
  })

  it("최근 개업 업체는 두 조건을 모두 통과한다", () => {
    const result = scoreBusinessV2(business({ businessStartDate: daysAgo(9) }), OPTS)
    expect(isVisibleByDefaultV2({ grade: result.grade, freshnessTier: result.freshnessTier })).toBe(
      true,
    )
  })

  it("출장지역(대구)을 선택하면 같은 기준으로 대구 업체가 만점 동선점수를 받는다", () => {
    const daeguBusiness = business({ sigungu: "대구수성구" })
    const result = scoreBusinessV2(daeguBusiness, {
      rules: RULES,
      now: NOW,
      selectedSigungu: ["대구수성구"],
    })
    expect(result.breakdown.proximityScore).toBe(SCORE_WEIGHTS_V2.proximity)
    expect(result.grade).toBe("A_PLUS")
  })
})
