import { describe, expect, it } from "vitest"

import { parseBusinessListFilters } from "@/features/businesses/parse-filters"
import { DEFAULT_FILTERS } from "@/features/businesses/types"

describe("parseBusinessListFilters", () => {
  it("빈 쿼리는 부천·인천 기본지역으로 떨어진다(PRODUCT_SPEC.md 9.1)", () => {
    const result = parseBusinessListFilters(new URLSearchParams())
    expect(result.region).toBe("BUCHEON_INCHEON")
    expect(result.page).toBe(DEFAULT_FILTERS.page)
  })

  it("region=ALL을 인식한다", () => {
    expect(parseBusinessListFilters(new URLSearchParams("region=ALL")).region).toBe("ALL")
  })

  it("유효하지 않은 등급은 무시한다", () => {
    expect(parseBusinessListFilters(new URLSearchParams("grade=Z")).grade).toBeNull()
    expect(parseBusinessListFilters(new URLSearchParams("grade=A")).grade).toBe("A")
  })

  it("유효하지 않은 개업기간은 무시한다(허용 목록만 통과)", () => {
    expect(parseBusinessListFilters(new URLSearchParams("days=45")).openedWithinDays).toBeNull()
    expect(parseBusinessListFilters(new URLSearchParams("days=90")).openedWithinDays).toBe(90)
  })

  it("전화보유 여부(hasPhone)를 boolean으로 파싱한다", () => {
    expect(parseBusinessListFilters(new URLSearchParams("hasPhone=true")).hasPhone).toBe(true)
    expect(parseBusinessListFilters(new URLSearchParams("hasPhone=false")).hasPhone).toBe(false)
    expect(parseBusinessListFilters(new URLSearchParams()).hasPhone).toBeNull()
  })

  it("검색어 앞뒤 공백을 제거한다", () => {
    expect(parseBusinessListFilters(new URLSearchParams("q=%20치과%20")).search).toBe("치과")
  })

  it("수신거부 필터 기본값은 false다 — 명시하지 않으면 콜 대기열 등 모든 기본 목록에서 수신거부 업체가 빠진다", () => {
    expect(parseBusinessListFilters(new URLSearchParams()).doNotCall).toBe(false)
  })

  it("?dnc=true를 명시하면 수신거부 업체만 보여줄 수 있다(제외·수신거부 화면)", () => {
    expect(parseBusinessListFilters(new URLSearchParams("dnc=true")).doNotCall).toBe(true)
  })

  it("view=excluded는 grade=EXCLUDED로 고정된다", () => {
    const result = parseBusinessListFilters(new URLSearchParams("view=excluded"))
    expect(result.grade).toBe("EXCLUDED")
  })

  it("view=recommended는 등급 지정 없이 EXCLUDED만 숨긴다", () => {
    const result = parseBusinessListFilters(new URLSearchParams("view=recommended"))
    expect(result.grade).toBeNull()
    expect(result.hideExcludedGrade).toBe(true)
  })

  it("view=recommended여도 grade를 명시하면 그 등급을 우선한다", () => {
    const result = parseBusinessListFilters(new URLSearchParams("view=recommended&grade=A"))
    expect(result.grade).toBe("A")
    expect(result.hideExcludedGrade).toBe(false)
  })
})
