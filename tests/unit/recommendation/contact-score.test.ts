import { describe, expect, it } from "vitest"

import { calculateContactScore } from "@/features/recommendation/contact-score"

describe("calculateContactScore", () => {
  it("전화번호가 없으면 0점 — 21.1 시나리오 4", () => {
    expect(calculateContactScore({ phoneNormalized: null, isPhoneMasked: false })).toBe(0)
  })

  it("마스킹된 전화번호는 0점", () => {
    expect(calculateContactScore({ phoneNormalized: "0637533", isPhoneMasked: true })).toBe(0)
  })

  it("일반 휴대폰 번호는 기본 8점(대표번호 형식 아님)", () => {
    expect(calculateContactScore({ phoneNormalized: "01012345678", isPhoneMasked: false })).toBe(8)
  })

  it("서울 지역번호(02) 유선전화는 대표번호 보너스 포함 10점", () => {
    expect(calculateContactScore({ phoneNormalized: "0212345678", isPhoneMasked: false })).toBe(10)
  })

  it("0507 안심번호는 대표번호 보너스 포함 10점", () => {
    expect(calculateContactScore({ phoneNormalized: "05071234567", isPhoneMasked: false })).toBe(10)
  })

  it("1588 대표번호 형식은 10점", () => {
    expect(calculateContactScore({ phoneNormalized: "15881234", isPhoneMasked: false })).toBe(10)
  })
})
