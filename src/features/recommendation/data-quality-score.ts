/**
 * PRODUCT_SPEC.md 8.4 데이터 품질(최대 5점): "상호·업종·개업일·사업번호가 충분함".
 * CLAUDE.md 보정: 이 QDB(포털DB) 소스에는 사업자번호 컬럼 자체가 없어 항상 비어 있으므로,
 * 4개 항목 중 충족한 개수 비율로 점수를 매겨 이 소스의 업체가 구조적으로 감점되지 않게 한다.
 */
export function calculateDataQualityScore(input: {
  isNameMasked: boolean
  industryName: string | null
  openedAt: string | null
  businessNo: string | null
}): number {
  const checks = [
    !input.isNameMasked,
    Boolean(input.industryName),
    Boolean(input.openedAt),
    Boolean(input.businessNo),
  ]
  const satisfied = checks.filter(Boolean).length
  return Math.round((satisfied / checks.length) * 5)
}
