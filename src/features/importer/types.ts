/**
 * QDB 업로드 파이프라인 공용 타입.
 *
 * CLAUDE.md "실제 QDB 데이터 보정사항"에 따라 실제 포털DB 소스는
 * 도로명주소/지번주소가 별도 컬럼으로 동시에 존재하고, 인허가일자 대신 등록일(포털 등록시각)만
 * 제공하며, 사업자번호·영업상태 컬럼이 없다. 이 타입들은 그 구조를 기준으로 한다.
 */

export type RawCell = string | number | Date | null

export type InternalField =
  | "businessName"
  | "industryName"
  | "addressRoad"
  | "addressLot"
  | "openedAt"
  | "phone"
  | "businessNo"
  | "businessStatus"

/** 자동인식된(또는 사용자가 수동 매칭한) 컬럼 매핑. 값은 원본 헤더 문자열, 없으면 null. */
export type ColumnMapping = Record<InternalField, string | null>

/** 저장을 막아야 하는 필수 필드. address는 addressRoad/addressLot 중 하나만 있으면 충족된다. */
export const REQUIRED_FIELDS: readonly InternalField[] = [
  "businessName",
  "industryName",
  "openedAt",
]

export interface NormalizedBusinessRow {
  sourceRowIndex: number

  businessName: string
  normalizedName: string
  isNameMasked: boolean

  industryName: string

  phoneRaw: string | null
  phoneNormalized: string | null
  isPhoneMasked: boolean

  addressRaw: string
  addressNormalized: string
  isAddressMasked: boolean
  isRoadAddress: boolean
  province: string | null
  city: string | null
  district: string | null
  dong: string | null

  /** YYYY-MM-DD. 이 소스는 항상 포털 등록일 기준이라 openedAtSource는 고정값이다. */
  openedAt: string
  openedAtSource: "PORTAL_REGISTERED_AT"

  businessNo: string | null
  sourceStatus: string | null
}

export interface RowError {
  sourceRowIndex: number
  reason: string
}

export interface ProcessRowsResult {
  columnMapping: ColumnMapping
  /** 파일의 원본 헤더 텍스트 목록(빈 셀 제외). 수동 컬럼매핑 드롭다운 선택지로 쓴다. */
  headerRow: string[]
  /** 자동인식 실패한 필수 필드. 비어있지 않으면 rows/errors는 계산되지 않고 수동 매핑을 요구해야 한다. */
  unmatchedRequiredFields: InternalField[]
  rows: NormalizedBusinessRow[]
  errors: RowError[]
  /** 헤더·안내문구 행을 제외한 전체 데이터 행 수 (성공+오류 합). */
  totalDataRows: number
  skippedAnnouncementRow: boolean
}
