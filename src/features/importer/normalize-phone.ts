import { isMaskedValue } from "./masking"

export interface NormalizedPhone {
  raw: string | null
  normalized: string | null
  isMasked: boolean
}

/**
 * PRODUCT_SPEC.md 7.1: 숫자만 남긴 phone_normalized를 만들고, 전화번호가 여러 개면
 * 첫 번째를 대표번호로 쓰고 원본은 phone_raw에 보존한다.
 */
export function normalizePhone(raw: string | number | null | undefined): NormalizedPhone {
  if (raw === null || raw === undefined) return { raw: null, normalized: null, isMasked: false }

  const trimmed = String(raw).trim()
  if (trimmed === "") return { raw: null, normalized: null, isMasked: false }

  const isMasked = isMaskedValue(trimmed)
  const first = trimmed.split(/[,/]/)[0].trim()
  const digits = first.replace(/[^0-9]/g, "")

  return { raw: trimmed, normalized: digits.length > 0 ? digits : null, isMasked }
}
