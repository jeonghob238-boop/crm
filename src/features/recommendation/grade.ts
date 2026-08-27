import type { BusinessGrade } from "@/types/domain"

/** PRODUCT_SPEC.md 8.5 등급 경계: A 85~100, B 70~84, C 55~69, 그 외 제외. */
export function calculateGrade(score: number): BusinessGrade {
  if (score >= 85) return "A"
  if (score >= 70) return "B"
  if (score >= 55) return "C"
  return "EXCLUDED"
}
