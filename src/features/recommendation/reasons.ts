import type { OpenedAtSource } from "@/types/domain"
import type { RecommendationReason, ScoreBreakdown } from "./types"

/** PRODUCT_SPEC.md 8.3 "추천이유 예시" 열의 카테고리별 문구. */
const CATEGORY_REASON: Record<string, string> = {
  의료: "신뢰가 중요하고 반복내원이 많은 의료 업종",
  약국: "전 연령 주민에게 필요한 근거리 생활 업종",
  교육: "아파트 학부모에게 직접 도달하기 좋음",
  운동: "생활권 회원 모집과 장기등록에 적합",
  뷰티: "근거리 반복이용과 여성 주민 타깃에 적합",
  주거생활: "아파트 입주민 수요와 직접 연결",
  전문서비스: "지역 주민 상담수요 확보 가능",
  생활서비스: "아파트 가구와 접점이 많은 생활업종",
}

function freshnessReason(openedAt: string | null, openedAtSource: OpenedAtSource, now: Date): string | null {
  if (!openedAt) return null
  const days = Math.floor((now.getTime() - new Date(`${openedAt}T00:00:00Z`).getTime()) / 86400000)
  if (days < 0) return null

  // CLAUDE.md: 이 소스는 인허가일이 아니라 포털 등록일이므로 출처를 문구에 명시한다.
  const suffix = openedAtSource === "PORTAL_REGISTERED_AT" ? "(포털 등록일 기준)" : ""
  const verb = openedAtSource === "PORTAL_REGISTERED_AT" ? "등록" : "개업"

  if (days <= 30) return `${verb} ${days}일 이내${suffix}`
  if (days <= 90) return `${verb} 3개월 이내${suffix}`
  if (days <= 180) return `${verb} 6개월 이내${suffix}`
  if (days <= 365) return `${verb} 1년 이내${suffix}`
  return null
}

/** PRODUCT_SPEC.md 8.6: 점수만 보여주지 않고 사람이 이해할 수 있는 이유를 2~4개 만든다. */
export function generateReasons(input: {
  breakdown: ScoreBreakdown
  matchedCategory: string | null
  openedAt: string | null
  openedAtSource: OpenedAtSource
  isRoadAddress: boolean
  city: string | null
  province: string | null
  now?: Date
}): RecommendationReason[] {
  const now = input.now ?? new Date()
  const reasons: string[] = []

  const fresh = freshnessReason(input.openedAt, input.openedAtSource, now)
  if (fresh) reasons.push(fresh)

  if (input.matchedCategory) {
    reasons.push(CATEGORY_REASON[input.matchedCategory] ?? `${input.matchedCategory} 업종에 적합`)
  }

  const hasContact = input.breakdown.contactScore > 0
  const hasRoadAddress = input.isRoadAddress
  if (hasContact && hasRoadAddress) {
    reasons.push("전화번호와 도로명주소 확보")
  } else if (hasContact) {
    reasons.push("전화번호 확보")
  } else if (hasRoadAddress) {
    reasons.push("도로명주소 확보")
  }

  if (input.breakdown.selectedRegionScore > 0) {
    const region = input.city ?? input.province
    reasons.push(region ? `현재 선택지역인 ${region} 소재` : "현재 선택지역 소재")
  }

  return reasons.slice(0, 4).map((label) => ({ label }))
}
