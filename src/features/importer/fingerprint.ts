import { createHash } from "node:crypto"

import type { NormalizedBusinessRow } from "./types"

export interface FingerprintResult {
  fingerprint: string | null
  manualReviewRequired: boolean
  manualReviewReason: string | null
}

function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex")
}

/**
 * PRODUCT_SPEC.md 7.4 중복판정 우선순위를 CLAUDE.md 보정사항에 맞게 적용한다.
 * 이 소스에는 사업자등록번호가 없으므로 우선순위 1번은 건너뛰고 2번(전화+주소)부터 시작하며,
 * 마스킹된 레코드는 fingerprint 계산에서 제외해 항상 신규로 취급하되(잘못된 병합 방지)
 * manual_review_required=true로 표시해 관리자가 수동 검토하게 한다.
 *
 * Node의 crypto 모듈을 쓰므로 서버(Route Handler)에서만 호출해야 한다(브라우저/워커에서 사용 금지).
 */
export function computeFingerprint(
  row: Pick<
    NormalizedBusinessRow,
    "isNameMasked" | "isPhoneMasked" | "isAddressMasked" | "phoneNormalized" | "addressNormalized" | "normalizedName"
  >
): FingerprintResult {
  if (row.isNameMasked || row.isPhoneMasked || row.isAddressMasked) {
    return {
      fingerprint: null,
      manualReviewRequired: true,
      manualReviewReason: "마스킹된 필드 포함 - 자동 중복판정 제외",
    }
  }

  if (row.phoneNormalized) {
    return {
      fingerprint: sha256(`phone:${row.phoneNormalized}|address:${row.addressNormalized}`),
      manualReviewRequired: false,
      manualReviewReason: null,
    }
  }

  return {
    fingerprint: sha256(`name:${row.normalizedName}|address:${row.addressNormalized}`),
    manualReviewRequired: false,
    manualReviewReason: null,
  }
}
