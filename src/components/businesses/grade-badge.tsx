import { Badge } from "@/components/ui/badge"
import { GRADE_LABELS_V2 } from "@/features/recommendation/v2/grade"
import type { RecommendationGradeV2 } from "@/features/recommendation/v2/types"
import { cn } from "@/lib/utils"
import { GRADE_LABEL, type BusinessGrade } from "@/types/domain"

/** PRODUCT_SPEC.md 17.1: 추천 A등급은 초록, 제외는 빨강 계열로 구분한다. */
const GRADE_CLASS: Record<BusinessGrade, string> = {
  A: "border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400",
  B: "border-sky-600/30 bg-sky-600/10 text-sky-700 dark:text-sky-400",
  C: "border-muted-foreground/30 bg-muted text-muted-foreground",
  EXCLUDED: "border-destructive/30 bg-destructive/10 text-destructive",
}

/**
 * V2 §10.5 등급. A+가 최우선(오늘·다음 영업일 방문)이라 A보다 강조한다.
 * 색 하나에만 의존하지 않도록 라벨 텍스트를 항상 함께 쓴다(PRODUCT_SPEC.md 17.2).
 */
const GRADE_CLASS_V2: Record<RecommendationGradeV2, string> = {
  A_PLUS: "border-emerald-600/50 bg-emerald-600/20 font-semibold text-emerald-700 dark:text-emerald-300",
  A: "border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400",
  B: "border-sky-600/30 bg-sky-600/10 text-sky-700 dark:text-sky-400",
  C: "border-muted-foreground/30 bg-muted text-muted-foreground",
  D: "border-muted-foreground/20 bg-muted/50 text-muted-foreground",
  EXCLUDED: "border-destructive/30 bg-destructive/10 text-destructive",
}

function isV2Grade(grade: string): grade is RecommendationGradeV2 {
  return grade === "A_PLUS" || grade === "D" || grade in GRADE_CLASS_V2
}

/**
 * V1(A/B/C/EXCLUDED)과 V2(A+/A/B/C/D/EXCLUDED) 등급을 모두 받는다.
 * 두 수집 경로가 공존하는 동안 한 목록에 섞여 나오기 때문이다.
 */
export function GradeBadge({
  grade,
  className,
}: {
  grade: BusinessGrade | RecommendationGradeV2
  className?: string
}) {
  // V1에만 있는 값은 V1 표를, 그 외는 V2 표를 쓴다.
  // "A"·"B"·"C"·"EXCLUDED"는 양쪽에 다 있고 스타일이 같아 어느 쪽으로 가도 결과가 동일하다.
  const isV1Only = grade === "A" || grade === "B" || grade === "C" || grade === "EXCLUDED"

  const label = isV1Only
    ? GRADE_LABEL[grade as BusinessGrade]
    : (GRADE_LABELS_V2[grade as RecommendationGradeV2] ?? String(grade))

  const classes = isV1Only
    ? GRADE_CLASS[grade as BusinessGrade]
    : isV2Grade(grade)
      ? GRADE_CLASS_V2[grade]
      : GRADE_CLASS.C

  return (
    <Badge variant="outline" className={cn(classes, className)}>
      {label}
    </Badge>
  )
}
