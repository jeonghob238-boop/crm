import { isMaskedValue } from "./masking"

export interface NormalizedName {
  raw: string
  normalized: string
  isMasked: boolean
}

/**
 * PRODUCT_SPEC.md 7장 정규화 규칙에 따라 상호명의 연속 공백을 정리하고,
 * 중복판정에 쓸 정규화 상호명(공백 제거)을 만든다.
 * CLAUDE.md: 마스킹된 상호명은 정규화 상호명 매칭·중복판정에 쓰지 않는다 — 그 판단은
 * fingerprint 계산 단계(isMasked 플래그)에서 이루어진다.
 */
export function normalizeBusinessName(raw: string): NormalizedName {
  const trimmed = raw.trim().replace(/\s+/g, " ")
  const normalized = trimmed.replace(/\s+/g, "")
  return { raw: trimmed, normalized, isMasked: isMaskedValue(trimmed) }
}
