import type { ColumnMapping, InternalField, RawCell } from "./types"
import { REQUIRED_FIELDS } from "./types"

/**
 * 자동인식 후보 헤더. PRODUCT_SPEC.md 6.2의 공공 인허가데이터 헤더에
 * CLAUDE.md가 확인한 실제 QDB(포털DB) 헤더(업체명/분류/전화/등록일/도로명주소/주소)를 더했다.
 */
export const CANDIDATE_HEADERS: Record<InternalField, readonly string[]> = {
  businessName: ["상호명", "사업장명", "업체명", "상호", "법인명", "사업체명"],
  industryName: [
    "업종명",
    "업태구분명",
    "업태명",
    "업태",
    "영업의종류",
    "인허가업종",
    "종목명",
    "분류",
  ],
  addressRoad: ["도로명전체주소", "사업장도로명전체주소", "도로명주소"],
  addressLot: ["소재지전체주소", "사업장주소", "주소"],
  openedAt: [
    "인허가일자",
    "개업일자",
    "개업일",
    "개업연월일",
    "허가일자",
    "설립일자",
    "등록일자",
    "등록일",
  ],
  phone: ["소재지전화", "전화번호", "연락처", "사업장전화번호", "대표전화", "전화"],
  businessNo: ["사업자등록번호", "사업자번호", "관리번호", "인허가번호"],
  businessStatus: ["영업상태명", "영업상태", "상태구분", "폐업여부"],
}

/** 헤더 행에서 내부 필드 → 원본 헤더 매핑을 자동으로 찾는다. */
export function autoMapColumns(headerRow: readonly RawCell[]): ColumnMapping {
  const normalizedHeaders = headerRow.map((h) => (typeof h === "string" ? h.trim() : ""))

  const mapping = {} as ColumnMapping
  for (const field of Object.keys(CANDIDATE_HEADERS) as InternalField[]) {
    const candidates = CANDIDATE_HEADERS[field]
    const matchedHeader = normalizedHeaders.find((h) => h !== "" && candidates.includes(h))
    mapping[field] = matchedHeader ?? null
  }
  return mapping
}

/**
 * 저장을 막아야 하는 필수 필드 누락 목록을 반환한다.
 * address는 addressRoad/addressLot 둘 중 하나만 있어도 충족된다.
 */
export function findUnmatchedRequiredFields(mapping: ColumnMapping): InternalField[] {
  const unmatched = REQUIRED_FIELDS.filter((field) => mapping[field] === null)
  if (mapping.addressRoad === null && mapping.addressLot === null) {
    unmatched.push("addressRoad")
  }
  return unmatched
}
