import { describe, expect, it } from "vitest"

import { normalizeDate } from "@/features/importer/normalize-date"

const NOW = new Date("2026-08-26T12:00:00Z")

describe("normalizeDate", () => {
  it("QDB 등록일 형식(분초 포함)을 날짜부분만 취해 YYYY-MM-DD로 변환한다", () => {
    expect(normalizeDate("2026-08-26 14:12:26", NOW)).toEqual({
      value: "2026-08-26",
      error: null,
    })
  })

  it("점/슬래시/붙임 형식을 처리한다", () => {
    expect(normalizeDate("2026.08.26", NOW).value).toBe("2026-08-26")
    expect(normalizeDate("2026/08/26", NOW).value).toBe("2026-08-26")
    expect(normalizeDate("20260826", NOW).value).toBe("2026-08-26")
  })

  it("엑셀 날짜 serial 값을 처리한다", () => {
    // 45895 => 2025-08-26 (엑셀 1900 날짜 시스템 기준)
    expect(normalizeDate(45895, NOW)).toEqual({ value: "2025-08-26", error: null })
  })

  it("Date 인스턴스를 처리한다", () => {
    expect(normalizeDate(new Date(Date.UTC(2026, 0, 15)), NOW).value).toBe("2026-01-15")
  })

  it("미래 날짜는 오류로 분류한다", () => {
    const result = normalizeDate("2099-01-01", NOW)
    expect(result.value).toBeNull()
    expect(result.error).toBe("미래 날짜")
  })

  it("1900년 이전 날짜는 오류로 분류한다", () => {
    const result = normalizeDate("1899-01-01", NOW)
    expect(result.value).toBeNull()
    expect(result.error).toBe("1900년 이전 날짜")
  })

  it("빈 값은 오류로 분류한다", () => {
    expect(normalizeDate(null, NOW).error).toBe("날짜 없음")
    expect(normalizeDate("", NOW).error).toBe("날짜 없음")
  })

  it("인식할 수 없는 형식은 오류로 분류한다", () => {
    expect(normalizeDate("모름", NOW).error).toBe("날짜 형식을 인식할 수 없음")
  })
})
