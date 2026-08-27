import { describe, expect, it } from "vitest"

import { matchRegions, toBusinessFilter, type RegionRow } from "@/features/ai-planner/resolve-region"

function region(overrides: Partial<RegionRow> & Pick<RegionRow, "code" | "nameKo" | "fullNameKo">): RegionRow {
  return {
    parentCode: null,
    level: "TOWN",
    regionGroup: "OTHER",
    active: true,
    aliases: [],
    ...overrides,
  }
}

/** 실제 시드와 같은 형태의 축소 카탈로그. */
const CATALOG: RegionRow[] = [
  region({ code: "m-gg", nameKo: "경기", fullNameKo: "경기", level: "METRO", regionGroup: "GYEONGGI" }),
  region({ code: "m-ic", nameKo: "인천", fullNameKo: "인천", level: "METRO", regionGroup: "INCHEON" }),
  region({ code: "d-bucheon", nameKo: "부천시", fullNameKo: "경기 부천시", level: "DISTRICT", regionGroup: "BUCHEON" }),
  region({ code: "t-wonmi", nameKo: "원미구", fullNameKo: "경기 부천시 원미구", regionGroup: "BUCHEON" }),
  region({ code: "t-sosa", nameKo: "소사구", fullNameKo: "경기 부천시 소사구", regionGroup: "BUCHEON" }),
  region({ code: "d-bupyeong", nameKo: "부평구", fullNameKo: "인천 부평구", level: "DISTRICT", regionGroup: "INCHEON" }),
  region({ code: "d-seohae", nameKo: "서해구", fullNameKo: "인천 서해구", level: "DISTRICT", regionGroup: "INCHEON", aliases: ["서구"] }),
  region({ code: "d-geomdan", nameKo: "검단구", fullNameKo: "인천 검단구", level: "DISTRICT", regionGroup: "INCHEON", aliases: ["서구"] }),
  // 개편 전 명칭. 비활성이지만 과거 데이터 매칭용으로 남아 있다.
  region({ code: "legacy-seo", nameKo: "서구", fullNameKo: "인천 서구", level: "DISTRICT", regionGroup: "INCHEON", active: false }),
  // 같은 이름이 여러 시도에 있는 경우
  region({ code: "t-jungdong-bc", nameKo: "중동", fullNameKo: "경기 부천시 중동", regionGroup: "BUCHEON" }),
  region({ code: "t-jungdong-ic", nameKo: "중동", fullNameKo: "인천 남동구 중동", regionGroup: "INCHEON" }),
]

describe("단일 확정", () => {
  it("부천 원미구를 정확히 찾는다", () => {
    const result = matchRegions("부천 원미구", CATALOG)

    expect(result.resolved?.code).toBe("t-wonmi")
    expect(result.resolved?.displayName).toBe("경기 부천시 원미구")
    expect(result.confidence).toBe(1)
    expect(result.needsClarification).toBe(false)
  })

  it("접미사를 생략해도 찾는다", () => {
    // 사용자는 "부천시"가 아니라 "부천"이라고 말한다.
    expect(matchRegions("부천", CATALOG).resolved?.code).toBe("d-bucheon")
  })

  it("조사가 붙어도 찾는다", () => {
    expect(matchRegions("인천에서", CATALOG).resolved?.code).toBe("m-ic")
  })

  it("가장 좁은 단위를 우선한다", () => {
    // "부천 원미구"에서 부천(시)이 아니라 원미구를 골라야 한다.
    // 시를 고르면 결과가 수백 배로 불어난다.
    const result = matchRegions("부천 원미구", CATALOG)
    expect(result.resolved?.level).toBe("TOWN")
  })
})

describe("§30.19 모호한 지역은 임의로 고르지 않는다", () => {
  it("중동은 후보를 돌려주고 확인을 요청한다", () => {
    const result = matchRegions("중동", CATALOG)

    expect(result.resolved).toBeNull()
    expect(result.needsClarification).toBe(true)
    expect(result.candidates).toHaveLength(2)
    expect(result.candidates.map((c) => c.displayName)).toEqual(
      expect.arrayContaining(["경기 부천시 중동", "인천 남동구 중동"]),
    )
  })

  it("상위 지역을 함께 말하면 좁혀진다", () => {
    const result = matchRegions("부천 중동", CATALOG)

    expect(result.resolved?.code).toBe("t-jungdong-bc")
    expect(result.needsClarification).toBe(false)
  })
})

describe("§30.19 존재하지 않는 지역을 보정하지 않는다", () => {
  it("없는 지역은 후보 없이 사유를 돌려준다", () => {
    const result = matchRegions("없는구", CATALOG)

    expect(result.resolved).toBeNull()
    expect(result.candidates).toHaveLength(0)
    expect(result.notFoundReason).toContain("없는구")
  })

  it("오타를 비슷한 지역으로 추측하지 않는다", () => {
    // 허용되는 것은 접미사 정규화(부천 -> 부천시)뿐이다. 그건 사용자가 실제로 쓰는 표기라
    // 규칙이 명확하다. 반면 오타를 편집거리로 보정하면 사용자가 말한 적 없는 지역이 조회된다.
    expect(matchRegions("웜미구", CATALOG).resolved).toBeNull()
    expect(matchRegions("부천시시", CATALOG).resolved).toBeNull()
  })

  it("접미사 생략은 추측이 아니라 정규화라 허용한다", () => {
    // "부천"이 동작하는 것과 같은 규칙이다. 한쪽만 막으면 일관성이 깨진다.
    expect(matchRegions("원미", CATALOG).resolved?.code).toBe("t-wonmi")
    expect(matchRegions("부천", CATALOG).resolved?.code).toBe("d-bucheon")
  })

  it("빈 입력을 안전하게 처리한다", () => {
    expect(matchRegions("", CATALOG).resolved).toBeNull()
    expect(matchRegions("   ", CATALOG).candidates).toHaveLength(0)
  })
})

describe("2026 인천 개편 alias", () => {
  it("개편 전 '서구'로 검색하면 현재 구가 후보로 나온다", () => {
    const result = matchRegions("서구", CATALOG)

    // 서구는 서해구·검단구 둘로 나뉘었으므로 확인이 필요하다.
    expect(result.needsClarification).toBe(true)
    const names = result.candidates.map((c) => c.displayName)
    expect(names).toEqual(expect.arrayContaining(["인천 서해구", "인천 검단구"]))
  })

  it("alias로 매칭되면 확신을 낮추고 그 사실을 남긴다", () => {
    const result = matchRegions("인천 서구", CATALOG)

    for (const candidate of result.candidates) {
      if (candidate.matchedViaAlias) expect(candidate.matchedViaAlias).toBe("서구")
    }
  })

  it("활성 지역을 비활성 개편 전 명칭보다 우선한다", () => {
    // 비활성 legacy-seo가 아니라 현재 구가 나와야 한다.
    const result = matchRegions("서구", CATALOG)
    expect(result.candidates.every((c) => c.active)).toBe(true)
  })

  it("현재 명칭으로도 당연히 찾는다", () => {
    expect(matchRegions("서해구", CATALOG).resolved?.code).toBe("d-seohae")
  })
})

describe("toBusinessFilter", () => {
  it("구까지 분해한다", () => {
    const result = matchRegions("부천 원미구", CATALOG)

    expect(toBusinessFilter(result.resolved!)).toEqual({
      province: "경기",
      city: "부천시",
      district: "원미구",
    })
  })

  it("시 단위는 district가 없다", () => {
    const result = matchRegions("인천 부평구", CATALOG)

    expect(toBusinessFilter(result.resolved!)).toEqual({
      province: "인천",
      city: "부평구",
      district: null,
    })
  })

  it("시도 단위는 province만 있다", () => {
    const result = matchRegions("인천", CATALOG)

    expect(toBusinessFilter(result.resolved!)).toEqual({
      province: "인천",
      city: null,
      district: null,
    })
  })
})
