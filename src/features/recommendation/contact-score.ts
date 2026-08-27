const AREA_CODES = ["02", "031", "032", "033", "041", "042", "043", "044", "051", "052", "053", "054", "055", "061", "062", "063", "064"]

/**
 * "대표번호 형식"(PRODUCT_SPEC.md 8.4)으로 인정하는 패턴:
 * - 지역번호 유선전화(서울 02, 그 외 0XX)
 * - 대표전화 국번(1588/1600/1644/1661/1666/1670/1688/1899 등, 8자리)
 * - 0507 안심번호(이 QDB 소스에서 흔한 사업자용 가상번호)
 */
function isRepresentativePhoneFormat(normalized: string): boolean {
  if (normalized.startsWith("0507") && normalized.length === 11) return true
  if (/^1(5|6|8)\d{6}$/.test(normalized)) return true
  if (AREA_CODES.some((code) => normalized.startsWith(code)) && normalized.length >= 9 && normalized.length <= 10) {
    return true
  }
  return false
}

/** PRODUCT_SPEC.md 8.4 연락 가능성(최대 10점): 정상 전화번호 8점 + 대표번호 형식 보너스 2점. */
export function calculateContactScore(input: {
  phoneNormalized: string | null
  isPhoneMasked: boolean
}): number {
  if (!input.phoneNormalized || input.isPhoneMasked) return 0

  let score = 8
  if (isRepresentativePhoneFormat(input.phoneNormalized)) score += 2
  return score
}
