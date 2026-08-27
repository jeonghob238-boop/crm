import type { BusinessGrade, LeadStatus } from "@/types/domain"
import { DEFAULT_FILTERS, type BusinessListFilters, type OpenedWithinDays } from "./types"

const VALID_GRADES: readonly BusinessGrade[] = ["A", "B", "C", "EXCLUDED"]
const VALID_STATUSES: readonly LeadStatus[] = [
  "NEW",
  "CALL_QUEUED",
  "CALLING",
  "INTERESTED",
  "QUOTE_SENT",
  "VISIT_SCHEDULED",
  "NEGOTIATING",
  "WON",
  "HOLD",
  "LOST",
  "DO_NOT_CALL",
]
const VALID_DAYS: readonly OpenedWithinDays[] = [30, 90, 180, 365, 1095]

function readBool(params: URLSearchParams, key: string, fallback: boolean | null): boolean | null {
  const value = params.get(key)
  if (value === "true") return true
  if (value === "false") return false
  if (value === null) return fallback
  return fallback
}

/**
 * URL 쿼리스트링 -> BusinessListFilters. 순수함수라 서버 컴포넌트와 유닛테스트 양쪽에서 쓴다.
 * 명시되지 않은 값은 DEFAULT_FILTERS를 따른다 — 특히 do_not_call은 기본 false라
 * 화면마다 따로 "수신거부는 빼줘"를 챙기지 않아도 콜 대기열 등 모든 기본 목록에서
 * 수신거부 업체가 자동으로 빠진다(PRODUCT_SPEC.md "수신거부 등록 시 콜 대기열에서 즉시 제외").
 * ?dnc=true를 명시해야만(제외·수신거부 화면) 수신거부 업체가 보인다.
 */
export function parseBusinessListFilters(params: URLSearchParams): BusinessListFilters {
  const region = params.get("region") === "ALL" ? "ALL" : DEFAULT_FILTERS.region

  const view = params.get("view")
  const gradeParam = params.get("grade")
  const grade =
    view === "excluded"
      ? "EXCLUDED"
      : VALID_GRADES.includes(gradeParam as BusinessGrade)
        ? (gradeParam as BusinessGrade)
        : DEFAULT_FILTERS.grade
  const hideExcludedGrade = view === "recommended" && grade === null

  const statusParam = params.get("status")
  const leadStatus = VALID_STATUSES.includes(statusParam as LeadStatus)
    ? (statusParam as LeadStatus)
    : DEFAULT_FILTERS.leadStatus

  const daysParam = Number(params.get("days"))
  const openedWithinDays = VALID_DAYS.includes(daysParam as OpenedWithinDays)
    ? (daysParam as OpenedWithinDays)
    : DEFAULT_FILTERS.openedWithinDays

  const minScoreParam = Number(params.get("minScore"))
  const minScore = Number.isFinite(minScoreParam) && minScoreParam > 0 ? minScoreParam : DEFAULT_FILTERS.minScore

  const pageParam = Number(params.get("page"))
  const page = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : DEFAULT_FILTERS.page

  // 진행상태를 명시적으로 "수신거부"로 고른 경우 do_not_call=false 기본값과
  // 동시에 걸리면 lead_status=DO_NOT_CALL AND do_not_call=false로 항상 0건이 된다
  // (수신거부 처리된 업체는 항상 do_not_call=true다). 이 경우엔 dnc 기본필터를 걸지 않는다.
  const doNotCallDefault = leadStatus === "DO_NOT_CALL" ? null : DEFAULT_FILTERS.doNotCall

  return {
    region,
    province: params.get("province") ?? DEFAULT_FILTERS.province,
    city: params.get("city") ?? DEFAULT_FILTERS.city,
    openedWithinDays,
    minScore,
    grade,
    hideExcludedGrade,
    industryCategory: params.get("category") ?? DEFAULT_FILTERS.industryCategory,
    hasPhone: readBool(params, "hasPhone", DEFAULT_FILTERS.hasPhone),
    assignedTo: params.get("assignedTo") ?? DEFAULT_FILTERS.assignedTo,
    leadStatus,
    doNotCall: readBool(params, "dnc", doNotCallDefault),
    search: params.get("q")?.trim() || DEFAULT_FILTERS.search,
    manualReviewRequired: readBool(params, "manualReview", DEFAULT_FILTERS.manualReviewRequired),
    page,
    pageSize: DEFAULT_FILTERS.pageSize,
  }
}
