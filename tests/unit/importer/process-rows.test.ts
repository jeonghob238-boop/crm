import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

import { detectAndDecodeText } from "@/features/importer/encoding"
import { parseCsvText } from "@/features/importer/parse-csv"
import { processRows } from "@/features/importer/process-rows"

const NOW = new Date("2026-08-26T12:00:00Z")

function loadFixtureRows(fileName: string) {
  const filePath = path.join(process.cwd(), "tests/fixtures", fileName)
  const buffer = readFileSync(filePath)
  const { text } = detectAndDecodeText(buffer)
  return parseCsvText(text)
}

describe("processRows (QDB CSV fixture)", () => {
  const rows = loadFixtureRows("qdb-sample.csv")
  const result = processRows(rows, { now: NOW })

  it("헤더를 자동인식하고 안내문구 행을 스킵한다", () => {
    expect(result.unmatchedRequiredFields).toEqual([])
    expect(result.skippedAnnouncementRow).toBe(true)
    expect(result.columnMapping).toEqual({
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

  it("정상 행을 정규화해 파싱한다", () => {
    const smile = result.rows.find((r) => r.businessName === "스마일치과의원")
    expect(smile).toBeDefined()
    expect(smile).toMatchObject({
      industryName: "병원,의원",
      phoneNormalized: "0212345678",
      isPhoneMasked: false,
      isNameMasked: false,
      openedAt: "2026-08-20",
      openedAtSource: "PORTAL_REGISTERED_AT",
      province: "서울",
      city: "강남구",
      dong: "역삼동",
    })
    // 도로명주소가 지번주소보다 우선한다.
    expect(smile?.addressRaw).toBe("서울특별시 강남구 테헤란로 123 (역삼동)")
  })

  it("일부 필드만 마스킹된 행도 정상 처리한다(전화만 마스킹)", () => {
    const row = result.rows.find((r) => r.businessName === "행복한의원")
    expect(row?.isPhoneMasked).toBe(true)
    expect(row?.isNameMasked).toBe(false)
    expect(row?.isAddressMasked).toBe(false)
  })

  it("이름·전화·주소가 모두 마스킹된 행을 감지한다", () => {
    const row = result.rows.find((r) => r.businessName.includes("남원연"))
    expect(row?.isNameMasked).toBe(true)
    expect(row?.isPhoneMasked).toBe(true)
    expect(row?.isAddressMasked).toBe(true)
  })

  it("필수 항목이 없는 행은 오류로 분류하고 결과에서 제외한다", () => {
    const missingName = result.errors.find((e) => e.reason.includes("업체명"))
    expect(missingName).toBeDefined()
    expect(result.rows.some((r) => r.phoneRaw === "02-1111-2222")).toBe(false)

    // 누락업체 행은 등록일이 비어 있어 "날짜 없음" 오류가 나야 한다.
    expect(result.errors.some((e) => e.reason.includes("날짜 없음"))).toBe(true)
  })

  it("미래 날짜·1900년 이전 날짜 행을 오류로 분류한다", () => {
    expect(result.errors.some((e) => e.reason.includes("미래 날짜"))).toBe(true)
    expect(result.errors.some((e) => e.reason.includes("1900년 이전"))).toBe(true)
    expect(result.rows.some((r) => r.businessName === "미래업체")).toBe(false)
    expect(result.rows.some((r) => r.businessName === "과거업체")).toBe(false)
  })

  it("군 주소(구 없음)를 올바르게 파싱한다", () => {
    const row = result.rows.find((r) => r.businessName === "양평필라테스")
    expect(row).toMatchObject({ province: "경기", city: "양평군", district: null, dong: "양평읍" })
  })

  it("구가 있는 시 주소를 올바르게 파싱한다", () => {
    const row = result.rows.find((r) => r.businessName === "행복한의원")
    expect(row).toMatchObject({ province: "경기", city: "화성시", district: "동탄구" })
  })
})

describe("processRows 수동 컬럼매핑", () => {
  it("자동인식에 실패한 헤더를 manualMapping으로 지정하면 정상 처리된다", () => {
    const rows = [
      ["일자", "이름", "카테고리", "주소지"],
      ["2026-01-01", "테스트업체", "학원", "서울특별시 강남구 테스트로 1"],
    ]

    const autoResult = processRows(rows)
    expect(autoResult.unmatchedRequiredFields.length).toBeGreaterThan(0)

    const manualResult = processRows(rows, {
      manualMapping: {
        businessName: "이름",
        industryName: "카테고리",
        addressLot: "주소지",
        openedAt: "일자",
      },
    })
    expect(manualResult.unmatchedRequiredFields).toEqual([])
    expect(manualResult.rows).toHaveLength(1)
    expect(manualResult.rows[0].businessName).toBe("테스트업체")
  })
})
