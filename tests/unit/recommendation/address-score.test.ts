import { describe, expect, it } from "vitest"

import { calculateAddressScore } from "@/features/recommendation/address-score"

describe("calculateAddressScore", () => {
  it("도로명주소+시군구+좌표성공이면 만점 10점", () => {
    expect(
      calculateAddressScore({ isRoadAddress: true, city: "강남구", geocodeStatus: "SUCCESS" })
    ).toBe(10)
  })

  it("주소가 불완전(시군구 추출 실패)해도 버리지 않고 주소품질만 낮춘다 — 21.1 시나리오 5", () => {
    expect(
      calculateAddressScore({ isRoadAddress: true, city: null, geocodeStatus: "PENDING" })
    ).toBe(5)
  })

  it("지번주소 fallback이면 도로명 5점을 받지 못한다", () => {
    expect(
      calculateAddressScore({ isRoadAddress: false, city: "강남구", geocodeStatus: "PENDING" })
    ).toBe(2)
  })

  it("좌표변환 실패/대기 상태는 3점을 받지 못한다", () => {
    expect(
      calculateAddressScore({ isRoadAddress: false, city: null, geocodeStatus: "FAILED" })
    ).toBe(0)
  })
})
