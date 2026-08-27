import { describe, expect, it } from "vitest"

import { autoMapColumns, findUnmatchedRequiredFields } from "@/features/importer/header-mapping"

describe("autoMapColumns", () => {
  it("실제 QDB(포털DB) 헤더를 인식한다", () => {
    const mapping = autoMapColumns(["등록일", "업체명", "전화", "분류", "주소", "도로명주소"])
    expect(mapping).toEqual({
      businessName: "업체명",
      industryName: "분류",
      addressRoad: "도로명주소",
      addressLot: "주소",
      openedAt: "등록일",
      phone: "전화",
      businessNo: null,
      businessStatus: null,
    })
  })

  it("공공 인허가데이터 헤더도 인식한다", () => {
    const mapping = autoMapColumns([
      "사업장명",
      "업태구분명",
      "사업장도로명전체주소",
      "인허가일자",
      "소재지전화",
      "사업자등록번호",
      "영업상태명",
    ])
    expect(mapping.businessName).toBe("사업장명")
    expect(mapping.industryName).toBe("업태구분명")
    expect(mapping.addressRoad).toBe("사업장도로명전체주소")
    expect(mapping.openedAt).toBe("인허가일자")
    expect(mapping.businessNo).toBe("사업자등록번호")
    expect(mapping.businessStatus).toBe("영업상태명")
  })
})

describe("findUnmatchedRequiredFields", () => {
  it("주소는 도로명·지번 중 하나만 있어도 충족된다", () => {
    const mapping = autoMapColumns(["등록일", "업체명", "분류", "주소"])
    expect(findUnmatchedRequiredFields(mapping)).toEqual([])
  })

  it("필수 필드가 전부 없으면 모두 보고한다", () => {
    const mapping = autoMapColumns(["엉뚱한컬럼"])
    expect(findUnmatchedRequiredFields(mapping)).toEqual([
      "businessName",
      "industryName",
      "openedAt",
      "addressRoad",
    ])
  })
})
