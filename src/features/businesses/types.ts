import type { BusinessGrade, LeadStatus } from "@/types/domain"

export type RegionPreset = "BUCHEON_INCHEON" | "ALL"

export type OpenedWithinDays = 30 | 90 | 180 | 365 | 1095

export interface BusinessListFilters {
  /** "BUCHEON_INCHEON"이면 PRODUCT_SPEC.md 9.1 기본지역, "ALL"이면 전국. province/city가 있으면 그걸 우선한다. */
  region: RegionPreset
  province: string | null
  city: string | null
  openedWithinDays: OpenedWithinDays | null
  minScore: number | null
  grade: BusinessGrade | null
  /** 추천후보 화면(view=recommended)용: 특정 등급을 지정하지 않고 EXCLUDED만 뺀다. */
  hideExcludedGrade: boolean
  industryCategory: string | null
  hasPhone: boolean | null
  assignedTo: string | null
  leadStatus: LeadStatus | null
  doNotCall: boolean | null
  search: string | null
  manualReviewRequired: boolean | null
  page: number
  pageSize: number
}

export const DEFAULT_FILTERS: BusinessListFilters = {
  region: "BUCHEON_INCHEON",
  province: null,
  city: null,
  openedWithinDays: null,
  minScore: null,
  grade: null,
  hideExcludedGrade: false,
  industryCategory: null,
  hasPhone: null,
  assignedTo: null,
  leadStatus: null,
  doNotCall: false,
  search: null,
  manualReviewRequired: null,
  page: 1,
  pageSize: 50,
}
