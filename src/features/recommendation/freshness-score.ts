/**
 * PRODUCT_SPEC.md 8.4 개업 최신성(최대 25점): 30일 25점, 90일 21점, 180일 17점, 1년 11점, 3년 4점.
 * 경계값은 "이하"로 판정한다(예: 정확히 30일 경과 시 25점, 31일부터 21점 구간).
 */
export function calculateFreshnessScore(openedAt: string | null, now: Date = new Date()): number {
  if (!openedAt) return 0

  const opened = new Date(`${openedAt}T00:00:00Z`)
  if (Number.isNaN(opened.getTime())) return 0

  const daysSince = Math.floor((now.getTime() - opened.getTime()) / 86400000)
  if (daysSince < 0) return 0

  if (daysSince <= 30) return 25
  if (daysSince <= 90) return 21
  if (daysSince <= 180) return 17
  if (daysSince <= 365) return 11
  if (daysSince <= 1095) return 4
  return 0
}
