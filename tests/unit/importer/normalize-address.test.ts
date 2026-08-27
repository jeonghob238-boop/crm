import { describe, expect, it } from "vitest"

import { normalizeAddress } from "@/features/importer/normalize-address"

describe("normalizeAddress", () => {
  it("도로명주소를 지번주소보다 우선한다", () => {
    const result = normalizeAddress({
      addressRoad: "서울특별시 강남구 테헤란로 123",
      addressLot: "서울특별시 강남구 역삼동 123",
    })
    expect(result.raw).toBe("서울특별시 강남구 테헤란로 123")
  })

  it("도로명주소가 없으면 지번주소로 fallback한다", () => {
    const result = normalizeAddress({ addressRoad: null, addressLot: "서울특별시 강남구 역삼동 123" })
    expect(result.raw).toBe("서울특별시 강남구 역삼동 123")
  })

  it("광역시 산하 구 주소에서 시도·구를 추출한다(시 레벨 없음)", () => {
    const result = normalizeAddress({
      addressRoad: "서울특별시 강남구 테헤란로 123 (역삼동)",
      addressLot: null,
    })
    expect(result.province).toBe("서울")
    expect(result.city).toBe("강남구")
    expect(result.district).toBeNull()
    expect(result.dong).toBe("역삼동")
  })

  it("시 산하 구가 있는 주소에서 시·구를 모두 추출한다", () => {
    const result = normalizeAddress({
      addressRoad: "경기도 화성시 동탄구 동탄대로5길 9",
      addressLot: null,
    })
    expect(result.province).toBe("경기")
    expect(result.city).toBe("화성시")
    expect(result.district).toBe("동탄구")
  })

  it("군 주소는 구가 없다", () => {
    const result = normalizeAddress({
      addressRoad: "경기도 양평군 양평읍 양평로 10",
      addressLot: null,
    })
    expect(result.province).toBe("경기")
    expect(result.city).toBe("양평군")
    expect(result.district).toBeNull()
    expect(result.dong).toBe("양평읍")
  })

  it("구가 없는 시 주소를 처리한다", () => {
    const result = normalizeAddress({ addressRoad: "강원특별자치도 원주시 남원로 55", addressLot: null })
    expect(result.province).toBe("강원")
    expect(result.city).toBe("원주시")
    expect(result.district).toBeNull()
  })

  it("마스킹된 주소를 감지한다", () => {
    const result = normalizeAddress({
      addressRoad: "전북특별자치도 남원시 남문로 *** ***",
      addressLot: null,
    })
    expect(result.isMasked).toBe(true)
  })

  it("도로명주소가 이미 축약된 시도명(경기·서울 등)을 쓰는 실제 QDB 케이스를 처리한다", () => {
    // 같은 업체의 지번주소는 "경기도", 도로명주소는 "경기"로 서로 다른 표기를 쓴다(실제 QDB 관찰값).
    const result = normalizeAddress({
      addressRoad: "경기 포천시 영중면 호국로2616번길 5",
      addressLot: "경기도 포천시 영중면 금주리 733",
    })
    expect(result.province).toBe("경기")
    expect(result.city).toBe("포천시")
  })

  it("연속 공백을 정리한다", () => {
    const result = normalizeAddress({ addressRoad: "서울특별시   강남구   테헤란로 123", addressLot: null })
    expect(result.normalized).toBe("서울특별시 강남구 테헤란로 123")
  })
})
