import { describe, expect, it } from "vitest"

import { computeFingerprint } from "@/features/importer/fingerprint"

const base = {
  isNameMasked: false,
  isPhoneMasked: false,
  isAddressMasked: false,
  phoneNormalized: "0212345678",
  addressNormalized: "서울특별시 강남구 테헤란로 123",
  normalizedName: "스마일치과의원",
}

describe("computeFingerprint", () => {
  it("전화+주소로 fingerprint를 만든다(우선순위 2)", () => {
    const result = computeFingerprint(base)
    expect(result.fingerprint).not.toBeNull()
    expect(result.manualReviewRequired).toBe(false)
  })

  it("전화번호가 없으면 이름+주소로 fingerprint를 만든다(우선순위 3)", () => {
    const result = computeFingerprint({ ...base, phoneNormalized: null })
    const expected = computeFingerprint({ ...base, phoneNormalized: null })
    expect(result.fingerprint).toEqual(expected.fingerprint)

    // 전화 유무로 다른 값이 나와야 한다(다른 우선순위 사용 확인).
    const withPhone = computeFingerprint(base)
    expect(result.fingerprint).not.toBe(withPhone.fingerprint)
  })

  it("동일 입력은 동일 fingerprint를 만든다(결정적)", () => {
    expect(computeFingerprint(base).fingerprint).toBe(computeFingerprint(base).fingerprint)
  })

  it("전화 또는 주소가 다르면 다른 fingerprint가 나온다", () => {
    const a = computeFingerprint(base)
    const b = computeFingerprint({ ...base, phoneNormalized: "0299998888" })
    expect(a.fingerprint).not.toBe(b.fingerprint)
  })

  it("마스킹된 필드가 있으면 fingerprint를 만들지 않고 수동검토로 표시한다", () => {
    for (const flag of ["isNameMasked", "isPhoneMasked", "isAddressMasked"] as const) {
      const result = computeFingerprint({ ...base, [flag]: true })
      expect(result.fingerprint).toBeNull()
      expect(result.manualReviewRequired).toBe(true)
    }
  })
})
