export type RegionMatcher = (business: { province: string | null; city: string | null }) => boolean

/**
 * PRODUCT_SPEC.md 9.1 기본지역(부천·인천 주무대):
 * province = '인천' OR (province = '경기' AND city = '부천시')
 *
 * 추천점수의 "현재 선택지역" 10점(8.4)은 사용자가 화면에서 고르는 지역 필터에 따라 달라지는
 * 값이라, 배치 채점(업로드/재평가) 시점에는 이 기본지역을 기준으로 계산해 저장한다.
 * 다른 지역(대구·부산 출장 등)을 기준으로 다시 보고 싶으면 규칙 변경 없이도
 * POST /api/recommendations/recalculate에 다른 매처를 넘겨 재평가하면 된다.
 */
export const DEFAULT_REGION_MATCHER: RegionMatcher = (business) =>
  business.province === "인천" || (business.province === "경기" && business.city === "부천시")

export function calculateSelectedRegionScore(
  business: { province: string | null; city: string | null },
  matcher: RegionMatcher = DEFAULT_REGION_MATCHER
): number {
  return matcher(business) ? 10 : 0
}
