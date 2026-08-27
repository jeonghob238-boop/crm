import { describe, expect, it } from "vitest"

import {
  isLikelyMissingRoadName,
  planGeocodeAttempts,
  simplifyAddressForGeocoding,
} from "@/features/geocoding/simplify-address"

/** 전부 실제 지오코딩 실패 사례에서 가져온 주소다. */

describe("층·호 접미사 제거", () => {
  it("층을 뗀다", () => {
    expect(simplifyAddressForGeocoding("인천광역시 남동구 구월로 308 2층")).toBe(
      "인천광역시 남동구 구월로 308",
    )
  })

  it("호를 뗀다", () => {
    expect(simplifyAddressForGeocoding("인천광역시 계양구 계양산로 216 201호")).toBe(
      "인천광역시 계양구 계양산로 216",
    )
  })

  it("나열형 호수를 뗀다", () => {
    expect(
      simplifyAddressForGeocoding("경기도 부천시 소사구 경인로536번길 20 3층 301, 302호"),
    ).toBe("경기도 부천시 소사구 경인로536번길 20")
  })

  it("건물명이 붙어 있어도 도로명+번호까지만 남긴다", () => {
    expect(
      simplifyAddressForGeocoding("인천 연수구 첨단대로 40 에스파이브시티건축물 제1동 제6층"),
    ).toBe("인천 연수구 첨단대로 40")
  })

  it("괄호 법정동을 뗀다", () => {
    expect(simplifyAddressForGeocoding("경기도 부천시 원미구 부일로 748 (중동)")).toBe(
      "경기도 부천시 원미구 부일로 748",
    )
  })

  it("번길 주소를 보존한다", () => {
    // 536번길의 숫자를 건물번호로 오인하면 전혀 다른 곳이 된다.
    expect(simplifyAddressForGeocoding("경기도 부천시 소사구 경인로536번길 20 3층")).toContain(
      "경인로536번길 20",
    )
  })

  it("이미 깔끔한 주소는 그대로 둔다", () => {
    const clean = "경기도 부천시 원미구 상일로 96"
    expect(simplifyAddressForGeocoding(clean)).toBe(clean)
  })
})

describe("도로명 누락 판별", () => {
  it("도로명이 없는 원본 결함을 잡아낸다", () => {
    // 시·구 다음에 바로 숫자가 온다. 도로명이 통째로 빠졌다.
    expect(isLikelyMissingRoadName("인천광역시 서구 285 현해타워2 3층 301, 302호")).toBe(true)
    expect(isLikelyMissingRoadName("인천광역시 서구 74 한들타워1차 4층")).toBe(true)
    expect(isLikelyMissingRoadName("인천광역시 미추홀구 383 자이타워 4층")).toBe(true)
  })

  it("정상 도로명주소는 통과시킨다", () => {
    expect(isLikelyMissingRoadName("인천광역시 남동구 구월로 308 2층")).toBe(false)
    expect(isLikelyMissingRoadName("경기도 부천시 소사구 경인로536번길 20")).toBe(false)
  })
})

describe("재시도 계획", () => {
  it("도로명이 없으면 시도하지 않는다", () => {
    // 재시도해도 못 찾는다. 호출만 낭비하고 사용자에게는 보완이 필요하다고 알려야 한다.
    const plan = planGeocodeAttempts("인천광역시 서구 285 현해타워2 3층")

    expect(plan.hopeless).toBe(true)
    expect(plan.candidates).toHaveLength(0)
  })

  it("층·호가 있으면 원본과 단순화본을 순서대로 시도한다", () => {
    const plan = planGeocodeAttempts("인천광역시 남동구 구월로 308 2층")

    expect(plan.hopeless).toBe(false)
    expect(plan.candidates).toEqual([
      "인천광역시 남동구 구월로 308 2층",
      "인천광역시 남동구 구월로 308",
    ])
  })

  it("이미 깔끔하면 한 번만 시도한다", () => {
    const plan = planGeocodeAttempts("경기도 부천시 원미구 상일로 96")
    expect(plan.candidates).toHaveLength(1)
  })

  it("빈 주소는 시도하지 않는다", () => {
    expect(planGeocodeAttempts("").hopeless).toBe(true)
    expect(planGeocodeAttempts("   ").hopeless).toBe(true)
  })
})
