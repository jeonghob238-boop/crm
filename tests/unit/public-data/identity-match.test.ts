import { describe, expect, it } from "vitest"

import {
  extractBuildingNumber,
  haversineMeters,
  matchBusiness,
  PROXIMITY_METERS,
  type MatchCandidate,
  type MatchInput,
} from "@/features/public-data/identity-match"

function input(overrides: Partial<MatchInput> = {}): MatchInput {
  return {
    sourceCode: "HIRA_HOSPITAL",
    sourceRecordId: "ykiho-new",
    permitNumber: null,
    permitCategory: null,
    businessNumberHash: null,
    normalizedName: "곰치과의원",
    normalizedAddress: "인천 부평구 부평대로 100",
    phoneNormalized: "0321234567",
    latitude: 37.49,
    longitude: 126.72,
    categoryCode: "51",
    ...overrides,
  }
}

function candidate(overrides: Partial<MatchCandidate> = {}): MatchCandidate {
  return {
    id: "biz-1",
    sourceLinks: [{ sourceCode: "HIRA_HOSPITAL", sourceRecordId: "ykiho-existing" }],
    permitNumber: null,
    permitCategory: null,
    businessNumberHash: null,
    normalizedName: "곰치과의원",
    normalizedAddress: "인천 부평구 부평대로 100",
    phoneNormalized: "0321234567",
    latitude: 37.49,
    longitude: 126.72,
    categoryCode: "51",
    ...overrides,
  }
}

describe("1순위: 같은 소스의 source_record_id", () => {
  it("일치하면 확신 1.0으로 자동 병합한다", () => {
    const result = matchBusiness(input({ sourceRecordId: "ykiho-existing" }), [candidate()])

    expect(result.decision).toBe("AUTO_MERGE")
    expect(result.rule).toBe("SOURCE_RECORD_ID")
    expect(result.confidence).toBe(1)
    expect(result.candidateId).toBe("biz-1")
  })

  it("상호·주소가 전부 달라도 source_record_id가 같으면 같은 업체다", () => {
    // 업체가 상호를 바꾸거나 이전한 경우다. 소스가 같은 레코드라고 말하면 그게 맞다.
    const result = matchBusiness(
      input({ sourceRecordId: "ykiho-existing", normalizedName: "새이름치과", normalizedAddress: "서울 강남구 테헤란로 1" }),
      [candidate()],
    )

    expect(result.decision).toBe("AUTO_MERGE")
    expect(result.rule).toBe("SOURCE_RECORD_ID")
  })
})

describe("2순위: 인허가번호 + 인허가 종류", () => {
  it("번호와 종류가 모두 같으면 자동 병합한다", () => {
    const result = matchBusiness(
      input({ permitNumber: "P-100", permitCategory: "의료기관", normalizedName: "다른이름" }),
      [candidate({ permitNumber: "P-100", permitCategory: "의료기관", normalizedName: "원래이름" })],
    )

    expect(result.decision).toBe("AUTO_MERGE")
    expect(result.rule).toBe("PERMIT_NUMBER")
  })

  it("번호가 같아도 종류가 다르면 병합하지 않는다", () => {
    // 같은 건물의 서로 다른 인허가가 번호를 재사용하는 소스가 있다.
    const result = matchBusiness(
      input({ permitNumber: "P-100", permitCategory: "의료기관", normalizedName: "다른이름" }),
      [candidate({ permitNumber: "P-100", permitCategory: "체육시설", normalizedName: "원래이름" })],
    )

    expect(result.decision).toBe("NO_MATCH")
  })
})

describe("3순위: 사업자번호 hash", () => {
  it("일치하면 자동 병합한다", () => {
    const result = matchBusiness(
      input({ businessNumberHash: "hash-abc", normalizedName: "다른이름" }),
      [candidate({ businessNumberHash: "hash-abc", normalizedName: "원래이름" })],
    )

    expect(result.decision).toBe("AUTO_MERGE")
    expect(result.rule).toBe("BUSINESS_NUMBER_HASH")
  })

  it("hash 원문을 증거에 남기지 않는다 (V2 §7.5)", () => {
    const result = matchBusiness(input({ businessNumberHash: "hash-abc" }), [
      candidate({ businessNumberHash: "hash-abc" }),
    ])

    expect(JSON.stringify(result.evidence)).not.toContain("hash-abc")
  })
})

describe("4순위: 상호 + 건물번호 + 전화", () => {
  it("셋 다 맞으면 자동 병합한다", () => {
    const result = matchBusiness(input(), [candidate({ sourceLinks: [{ sourceCode: "OTHER_SOURCE", sourceRecordId: "other" }] })])

    expect(result.decision).toBe("AUTO_MERGE")
    expect(result.rule).toBe("NAME_BUILDING_PHONE")
    expect(result.confidence).toBeGreaterThanOrEqual(0.9)
  })

  it("전화가 없으면 자동 병합하지 않고 검토로 보낸다", () => {
    // 같은 상가에 같은 이름의 프랜차이즈 지점이 둘 있는 경우가 실제로 있다.
    const result = matchBusiness(input({ phoneNormalized: null }), [
      candidate({ sourceLinks: [{ sourceCode: "OTHER_SOURCE", sourceRecordId: "other" }], phoneNormalized: null }),
    ])

    expect(result.decision).toBe("REVIEW")
    expect(result.rule).toBe("NAME_BUILDING_PHONE")
    expect(result.confidence).toBeLessThan(0.9)
  })

  it("상호가 다르면 건물·전화가 같아도 매칭하지 않는다", () => {
    // 한 건물의 대표번호를 여러 업체가 공유하는 경우가 있다.
    const result = matchBusiness(input({ normalizedName: "가나다의원" }), [
      candidate({ sourceLinks: [{ sourceCode: "OTHER_SOURCE", sourceRecordId: "other" }], normalizedName: "전혀다른약국" }),
    ])

    expect(result.decision).toBe("NO_MATCH")
  })

  it("건물번호가 다르면 4순위가 성립하지 않는다", () => {
    const result = matchBusiness(input({ normalizedAddress: "인천 부평구 부평대로 200" }), [
      candidate({ sourceLinks: [{ sourceCode: "OTHER_SOURCE", sourceRecordId: "other" }], latitude: null, longitude: null }),
    ])

    expect(result.rule).not.toBe("NAME_BUILDING_PHONE")
  })
})

describe("5순위: 상호 + 좌표 30m 이내 + 유사업종", () => {
  it("업종까지 같으면 높은 확신으로 검토에 올린다", () => {
    const result = matchBusiness(
      input({ normalizedAddress: null, phoneNormalized: null }),
      [candidate({ sourceLinks: [{ sourceCode: "OTHER_SOURCE", sourceRecordId: "other" }], normalizedAddress: null, phoneNormalized: null })],
    )

    expect(result.rule).toBe("NAME_PROXIMITY_CATEGORY")
    expect(result.decision).toBe("REVIEW")
    expect(result.confidence).toBe(0.85)
  })

  it("업종이 다르면 확신이 더 낮다", () => {
    const result = matchBusiness(
      input({ normalizedAddress: null, phoneNormalized: null, categoryCode: "81" }),
      [candidate({ sourceLinks: [{ sourceCode: "OTHER_SOURCE", sourceRecordId: "other" }], normalizedAddress: null, phoneNormalized: null, categoryCode: "51" })],
    )

    expect(result.confidence).toBe(0.6)
  })

  it("좌표가 30m를 넘으면 매칭하지 않는다", () => {
    const result = matchBusiness(
      input({ normalizedAddress: null, phoneNormalized: null }),
      [
        candidate({
          sourceLinks: [{ sourceCode: "OTHER_SOURCE", sourceRecordId: "other" }],
          normalizedAddress: null,
          phoneNormalized: null,
          // 약 1km 북쪽
          latitude: 37.499,
          longitude: 126.72,
        }),
      ],
    )

    expect(result.decision).toBe("NO_MATCH")
  })

  it("좌표 기반 매칭은 절대 자동 병합하지 않는다", () => {
    // 소스마다 좌표 오차가 있어 사람 확인이 필요하다.
    const result = matchBusiness(
      input({ normalizedAddress: null, phoneNormalized: null }),
      [candidate({ sourceLinks: [{ sourceCode: "OTHER_SOURCE", sourceRecordId: "other" }], normalizedAddress: null, phoneNormalized: null })],
    )

    expect(result.decision).not.toBe("AUTO_MERGE")
  })
})

describe("후보가 여럿일 때", () => {
  it("가장 확신이 높은 후보를 고른다", () => {
    const weak = candidate({
      id: "weak",
      sourceLinks: [{ sourceCode: "OTHER_SOURCE", sourceRecordId: "other-1" }],
      normalizedAddress: null,
      phoneNormalized: null,
      categoryCode: "99",
    })
    const strong = candidate({ id: "strong", sourceLinks: [{ sourceCode: "OTHER_SOURCE", sourceRecordId: "other-2" }] })

    const result = matchBusiness(input(), [weak, strong])

    expect(result.candidateId).toBe("strong")
  })

  it("후보가 없으면 신규다", () => {
    const result = matchBusiness(input(), [])

    expect(result.decision).toBe("NO_MATCH")
    expect(result.candidateId).toBeNull()
  })

  it("1순위가 있으면 다른 후보의 높은 점수보다 우선한다", () => {
    const heuristic = candidate({ id: "heuristic", sourceLinks: [{ sourceCode: "OTHER_SOURCE", sourceRecordId: "other" }] })
    const exact = candidate({
      id: "exact",
      sourceLinks: [{ sourceCode: "HIRA_HOSPITAL", sourceRecordId: "ykiho-new" }],
      normalizedName: "완전히다른이름",
      normalizedAddress: null,
      phoneNormalized: null,
      latitude: null,
      longitude: null,
    })

    const result = matchBusiness(input(), [heuristic, exact])

    expect(result.candidateId).toBe("exact")
    expect(result.rule).toBe("SOURCE_RECORD_ID")
  })
})

describe("extractBuildingNumber", () => {
  it("도로명 뒤 건물번호를 뽑는다", () => {
    expect(extractBuildingNumber("인천 부평구 부평대로 100")).toBe("100")
    expect(extractBuildingNumber("경기 부천시 길주로 42-5")).toBe("42-5")
  })

  it("층·호수는 건물번호로 보지 않는다", () => {
    // 같은 건물의 다른 층을 다른 업체로 보면 안 된다.
    expect(extractBuildingNumber("인천 부평구 부평대로 100 3층 301호")).toBe("100")
  })

  it("도로명이 없으면 null이다", () => {
    expect(extractBuildingNumber("인천 부평구 부평동 산 12")).toBeNull()
    expect(extractBuildingNumber(null)).toBeNull()
  })
})

describe("haversineMeters", () => {
  it("같은 좌표는 0m다", () => {
    expect(haversineMeters({ latitude: 37.5, longitude: 127 }, { latitude: 37.5, longitude: 127 })).toBe(0)
  })

  it("좌표가 없으면 null이다", () => {
    expect(haversineMeters({ latitude: null, longitude: null }, { latitude: 37.5, longitude: 127 })).toBeNull()
  })

  it("30m 문턱 근처를 정확히 계산한다", () => {
    // 위도 0.0002도 ≈ 22m
    const d = haversineMeters({ latitude: 37.5, longitude: 127 }, { latitude: 37.5002, longitude: 127 })
    expect(d).not.toBeNull()
    expect(d as number).toBeGreaterThan(20)
    expect(d as number).toBeLessThan(PROXIMITY_METERS)
  })
})
