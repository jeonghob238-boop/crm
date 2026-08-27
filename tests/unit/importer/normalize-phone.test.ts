import { describe, expect, it } from "vitest"

import { normalizePhone } from "@/features/importer/normalize-phone"

describe("normalizePhone", () => {
  it("숫자만 남긴 phone_normalized를 만든다", () => {
    expect(normalizePhone("02-1234-5678")).toEqual({
      raw: "02-1234-5678",
      normalized: "0212345678",
      isMasked: false,
    })
  })

  it("마스킹된 전화번호는 isMasked=true이고 normalized는 남은 숫자만 담는다", () => {
    const result = normalizePhone("063-***-7533")
    expect(result.isMasked).toBe(true)
    expect(result.normalized).toBe("0637533")
  })

  it("여러 번호 중 첫 번째를 대표번호로 쓴다", () => {
    expect(normalizePhone("02-1234-5678,010-9999-8888").normalized).toBe("0212345678")
  })

  it("빈 값은 null을 반환한다", () => {
    expect(normalizePhone(null)).toEqual({ raw: null, normalized: null, isMasked: false })
    expect(normalizePhone("")).toEqual({ raw: null, normalized: null, isMasked: false })
  })
})
