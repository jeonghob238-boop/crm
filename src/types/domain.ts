export type UserRole = "ADMIN" | "CALLER" | "FIELD"

export type LeadStatus =
  | "NEW"
  | "CALL_QUEUED"
  | "CALLING"
  | "INTERESTED"
  | "QUOTE_SENT"
  | "VISIT_SCHEDULED"
  | "NEGOTIATING"
  | "WON"
  | "HOLD"
  | "LOST"
  | "DO_NOT_CALL"

export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = {
  NEW: "신규",
  CALL_QUEUED: "콜예정",
  CALLING: "통화중",
  INTERESTED: "관심",
  QUOTE_SENT: "견적발송",
  VISIT_SCHEDULED: "방문예정",
  NEGOTIATING: "협의중",
  WON: "계약완료",
  HOLD: "보류",
  LOST: "거절",
  DO_NOT_CALL: "수신거부",
}

export type ActivityType =
  | "IMPORT"
  | "CALL_ATTEMPT"
  | "CALL_CONNECTED"
  | "SMS"
  | "KAKAO_MESSAGE"
  | "VISIT"
  | "QUOTE"
  | "STATUS_CHANGE"
  | "MEMO"
  | "DO_NOT_CALL"

export type BusinessGrade = "A" | "B" | "C" | "EXCLUDED"

export const GRADE_LABEL: Record<BusinessGrade, string> = {
  A: "A등급",
  B: "B등급",
  C: "C등급",
  EXCLUDED: "제외",
}

export type GeocodeStatus = "PENDING" | "SUCCESS" | "FAILED"

/**
 * 개업일 출처 구분. 실제 QDB(인허가 원본)에는 opened_at이 인허가일자지만,
 * 포털DB류 상업 크롤링 소스에는 개업일이 없고 "등록일"만 있어 이를 구분한다.
 * CLAUDE.md의 "실제 QDB 데이터 보정사항" 참고.
 */
export type OpenedAtSource = "LICENSE_DATE" | "PORTAL_REGISTERED_AT" | "UNKNOWN"

export interface RecommendationReason {
  label: string
}

export interface Business {
  id: string
  workspaceId: string
  fingerprint: string | null
  businessNo: string | null
  businessName: string
  normalizedName: string
  industryName: string
  industryCategory: string | null
  phoneRaw: string | null
  phoneNormalized: string | null
  isPhoneMasked: boolean
  addressRaw: string
  addressNormalized: string
  isAddressMasked: boolean
  province: string | null
  city: string | null
  district: string | null
  dong: string | null
  latitude: number | null
  longitude: number | null
  geocodeStatus: GeocodeStatus
  openedAt: string | null
  openedAtSource: OpenedAtSource
  sourceStatus: string | null
  score: number
  grade: BusinessGrade
  recommendationReasons: RecommendationReason[]
  ruleVersion: number
  manualOverride: boolean
  overrideReason: string | null
  leadStatus: LeadStatus
  assignedTo: string | null
  nextActionAt: string | null
  lastContactedAt: string | null
  doNotCall: boolean
  doNotCallAt: string | null
  sourceFileName: string | null
  sourceImportId: string | null
  version: number
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}
