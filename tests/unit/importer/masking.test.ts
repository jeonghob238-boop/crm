import { describe, expect, it } from "vitest"

import { isMaskedValue } from "@/features/importer/masking"

describe("isMaskedValue", () => {
  it("2개 이상의 *를 포함하면 마스킹으로 판단한다", () => {
    expect(isMaskedValue("063-***-7533")).toBe(true)
    expect(isMaskedValue("남원연****과의원")).toBe(true)
  })

  it("*가 0~1개면 마스킹이 아니다", () => {
    expect(isMaskedValue("02-1234-5678")).toBe(false)
    expect(isMaskedValue("A*B")).toBe(false)
  })

  it("빈 값은 마스킹이 아니다", () => {
    expect(isMaskedValue(null)).toBe(false)
    expect(isMaskedValue(undefined)).toBe(false)
    expect(isMaskedValue("")).toBe(false)
  })
})
