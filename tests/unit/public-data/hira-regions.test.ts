import { describe, expect, it } from "vitest"

import {
  BUCHEON_SIGUNGU_CODES,
  defaultSalesRegions,
  findSigungu,
  HIRA_REGIONS,
  INCHEON_SIDO_CODE,
  listSido,
  listSigungu,
} from "@/features/public-data/regions/hira-regions"

/**
 * 이 테스트들은 코드표의 "함정"을 고정한다.
 * HIRA가 코드체계를 바꾸면 조용히 엉뚱한 지역을 조회하는 대신 여기서 먼저 깨져야 한다.
 */
describe("HIRA 코드표", () => {
  it("전국 시군구를 담고 있다", () => {
    expect(HIRA_REGIONS.length).toBeGreaterThan(200)
  })

  it("17개 시도가 있다", () => {
    expect(listSido()).toHaveLength(17)
  })
})

describe("함정 1: 시도코드가 표준과 다르다", () => {
  it("인천은 220000이다 (표준 코드 230000이 아니다)", () => {
    // 표준 행정코드를 넣으면 오류 없이 대구가 조회된다.
    const incheon = listSido().find((s) => s.sidoNm === "인천")
    expect(incheon?.sidoCd).toBe("220000")
  })

  it("230000은 대구다", () => {
    const daegu = listSido().find((s) => s.sidoCd === "230000")
    expect(daegu?.sidoNm).toBe("대구")
  })

  it("경기는 310000이다", () => {
    expect(listSido().find((s) => s.sidoNm === "경기")?.sidoCd).toBe("310000")
  })
})

describe("함정 2: 부천시는 폐지된 3개 구로 쪼개져 있다", () => {
  it("부천 구 코드 3개가 실제로 존재한다", () => {
    // 부천시는 2016년에 구를 폐지했지만 HIRA는 아직 소사·오정·원미를 쓴다.
    for (const code of BUCHEON_SIGUNGU_CODES) {
      expect(HIRA_REGIONS.some((r) => r.sgguCd === code)).toBe(true)
    }
  })

  it("'부천시'라는 단일 시군구는 없다", () => {
    expect(HIRA_REGIONS.some((r) => r.sgguNm === "부천시")).toBe(false)
  })

  it("이름으로 찾으면 3개 구가 모두 나온다", () => {
    const found = findSigungu("부천")
    expect(found).toHaveLength(3)
    expect(found.every((r) => r.sidoCd === "310000")).toBe(true)
  })
})

describe("함정 3: 광주광역시가 두 시도코드에 걸쳐 있다", () => {
  it("240000(광주)만 조회하면 시내 대부분이 누락된다", () => {
    const gwangjuOnly = listSigungu("240000")
    // 동구·북구뿐이다. 서구·광산구·남구가 없다.
    expect(gwangjuOnly.length).toBeLessThan(3)
  })

  it("나머지 구는 360000(전남광주)에 전남과 섞여 있다", () => {
    const names = listSigungu("360000").map((r) => r.sgguNm)
    expect(names).toContain("광주서구")
    expect(names).toContain("광주광산구")
    // 같은 코드 안에 전남 시군들이 함께 있다.
    expect(names).toContain("목포시")
  })

  it("이름으로 찾으면 흩어진 구를 모두 회수한다", () => {
    const found = findSigungu("광주")
    const codes = new Set(found.map((r) => r.sidoCd))
    // 두 시도코드에 걸쳐 나온다는 사실 자체를 고정한다.
    expect(codes.size).toBeGreaterThan(1)
    expect(found.length).toBeGreaterThanOrEqual(5)
  })
})

describe("기본 영업지역 (V2 §9.1 부천·인천)", () => {
  it("인천 전체와 부천 3개 구를 포함한다", () => {
    const regions = defaultSalesRegions()

    const incheonCount = regions.filter((r) => r.sidoCode === INCHEON_SIDO_CODE).length
    expect(incheonCount).toBeGreaterThanOrEqual(10)

    for (const code of BUCHEON_SIGUNGU_CODES) {
      expect(regions.some((r) => r.sigunguCode === code)).toBe(true)
    }
  })

  it("모든 항목이 시도·시군구 코드를 갖는다", () => {
    // 시군구 없이 시도만 조회하면 인천 전역을 한 번에 훑어 일일 호출한도를 낭비한다.
    for (const region of defaultSalesRegions()) {
      expect(region.sidoCode).toMatch(/^\d{6}$/)
      expect(region.sigunguCode).toMatch(/^\d{6}$/)
    }
  })
})

describe("findSigungu", () => {
  it("빈 문자열에는 아무것도 주지 않는다", () => {
    expect(findSigungu("")).toEqual([])
    expect(findSigungu("   ")).toEqual([])
  })

  it("공백을 무시하고 찾는다", () => {
    // 사용자가 "인천 부평"이라고 띄어 써도 "인천부평구"를 찾아야 한다.
    expect(findSigungu("인천 부평")).toHaveLength(1)
    expect(findSigungu("인천부평")).toHaveLength(1)
  })
})
