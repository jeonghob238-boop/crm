import { describe, expect, it } from "vitest"

import { HIRA_REGIONS } from "@/features/public-data/regions/hira-regions"
import { splitSigungu } from "@/features/public-data/regions/split-sigungu"

describe("광역시: 시도명 접두사를 뗀다", () => {
  it("인천부평구 -> 부평구", () => {
    expect(splitSigungu("인천", "인천부평구")).toEqual({ city: "부평구", district: null })
  })

  it("대구수성구 -> 수성구", () => {
    expect(splitSigungu("대구", "대구수성구")).toEqual({ city: "수성구", district: null })
  })

  it("인천강화군 -> 강화군", () => {
    expect(splitSigungu("인천", "인천강화군")).toEqual({ city: "강화군", district: null })
  })

  it("2026년 개편된 인천 신설 구도 처리한다", () => {
    expect(splitSigungu("인천", "인천제물포구")).toEqual({ city: "제물포구", district: null })
    expect(splitSigungu("인천", "인천서해구")).toEqual({ city: "서해구", district: null })
  })
})

describe("구를 둔 시: 시명을 city, 구를 district로", () => {
  it("부천 3개 구를 모두 부천시로 모은다", () => {
    // §9.1의 기본 지역 필터가 city='부천시'로 조회하므로 이게 맞아야 한다.
    expect(splitSigungu("경기", "부천원미구")).toEqual({ city: "부천시", district: "원미구" })
    expect(splitSigungu("경기", "부천소사구")).toEqual({ city: "부천시", district: "소사구" })
    expect(splitSigungu("경기", "부천오정구")).toEqual({ city: "부천시", district: "오정구" })
  })

  it("성남·수원·안양·안산도 같은 규칙을 따른다", () => {
    expect(splitSigungu("경기", "성남분당구")).toEqual({ city: "성남시", district: "분당구" })
    expect(splitSigungu("경기", "수원팔달구")).toEqual({ city: "수원시", district: "팔달구" })
    expect(splitSigungu("경기", "안양만안구")).toEqual({ city: "안양시", district: "만안구" })
    expect(splitSigungu("경기", "안산단원구")).toEqual({ city: "안산시", district: "단원구" })
  })

  it("구 이름이 긴 고양시도 시명만 떼어낸다", () => {
    // "고양일산서구"에서 "고양일산"을 접두사로 잡으면 안 된다.
    expect(splitSigungu("경기", "고양일산서구")).toEqual({ city: "고양시", district: "일산서구" })
    expect(splitSigungu("경기", "고양덕양구")).toEqual({ city: "고양시", district: "덕양구" })
  })

  it("용인·화성도 처리한다", () => {
    expect(splitSigungu("경기", "용인기흥구")).toEqual({ city: "용인시", district: "기흥구" })
    expect(splitSigungu("경기", "화성동탄구")).toEqual({ city: "화성시", district: "동탄구" })
  })
})

describe("접두사가 없는 경우", () => {
  it("서울의 구는 그대로 city가 된다", () => {
    expect(splitSigungu("서울", "강남구")).toEqual({ city: "강남구", district: null })
  })

  it("구가 없는 시·군은 그대로 둔다", () => {
    expect(splitSigungu("경기", "광명시")).toEqual({ city: "광명시", district: null })
    expect(splitSigungu("경기", "가평군")).toEqual({ city: "가평군", district: null })
    expect(splitSigungu("전남광주", "목포시")).toEqual({ city: "목포시", district: null })
  })

  it("경기 광주시를 광주광역시로 오해하지 않는다", () => {
    // 이름이 겹치지만 시도가 다르고 '시'로 끝나므로 구 분해 대상이 아니다.
    expect(splitSigungu("경기", "광주시")).toEqual({ city: "광주시", district: null })
  })

  it("빈 값을 안전하게 처리한다", () => {
    expect(splitSigungu("경기", "")).toEqual({ city: "", district: null })
    expect(splitSigungu("경기", "   ")).toEqual({ city: "", district: null })
  })
})

describe("코드표 전체 적용", () => {
  it("259개 시군구 모두 빈 city를 만들지 않는다", () => {
    for (const region of HIRA_REGIONS) {
      const split = splitSigungu(region.sidoNm, region.sgguNm)
      expect(split.city, `${region.sidoNm}/${region.sgguNm}`).not.toBe("")
    }
  })

  it("district가 있으면 city는 반드시 시로 끝난다", () => {
    for (const region of HIRA_REGIONS) {
      const split = splitSigungu(region.sidoNm, region.sgguNm)
      if (split.district !== null) {
        expect(split.city.endsWith("시"), `${region.sgguNm} -> ${split.city}`).toBe(true)
      }
    }
  })

  it("분해 결과에 시도명이 남지 않는다", () => {
    // "인천부평구"처럼 시도명이 city에 남으면 지역 필터가 다시 어긋난다.
    for (const region of HIRA_REGIONS) {
      const split = splitSigungu(region.sidoNm, region.sgguNm)
      expect(split.city.startsWith(region.sidoNm) && split.city !== region.sidoNm).toBe(false)
    }
  })
})
