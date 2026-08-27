import type { RecommendationRule, ScorableBusiness } from "@/features/recommendation/types"

/** 실제 seed 마이그레이션(20260826060000)의 일부를 그대로 옮긴 테스트용 규칙 목록. */
export const TEST_RULES: RecommendationRule[] = [
  { ruleType: "EXCLUDE", category: "음식·주점", keyword: "일반음식점", scoreValue: 0, isActive: true },
  { ruleType: "EXCLUDE", category: "음식·주점", keyword: "카페", scoreValue: 0, isActive: true },
  { ruleType: "EXCLUDE", category: "전환가능성낮음", keyword: "제조공장", scoreValue: 0, isActive: true },
  { ruleType: "INCLUDE", category: "의료", keyword: "치과", scoreValue: 40, isActive: true },
  { ruleType: "INCLUDE", category: "의료", keyword: "병원", scoreValue: 40, isActive: true },
  { ruleType: "INCLUDE", category: "교육", keyword: "학원", scoreValue: 36, isActive: true },
  { ruleType: "INCLUDE", category: "운동", keyword: "헬스", scoreValue: 34, isActive: true },
]

export function makeBusiness(overrides: Partial<ScorableBusiness> = {}): ScorableBusiness {
  return {
    industryName: "치과",
    openedAt: "2026-08-20",
    openedAtSource: "PORTAL_REGISTERED_AT",
    phoneNormalized: "0212345678",
    isPhoneMasked: false,
    isRoadAddress: true,
    city: "강남구",
    province: "서울",
    geocodeStatus: "PENDING",
    isNameMasked: false,
    businessNo: null,
    sourceStatus: null,
    ...overrides,
  }
}
