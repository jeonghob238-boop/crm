import type { ColumnMapping } from "./types"

/**
 * CLAUDE.md: 모든 QDB 샘플 파일은 1행 헤더, 2행이 서비스 안내 문구
 * ("사업자정보 공개를 원치않는 업체의 일부 주소는..." 또는 "비회원 샘플 페이지입니다...")이고
 * 실제 데이터는 3행부터 시작한다. 헤더 위치를 행 인덱스로 고정하지 않고,
 * "헤더 다음 행이 필수 컬럼(업체명·주소) 값이 비어있고 첫 컬럼만 긴 문장인 경우" 규칙으로 판별한다.
 */
export function isAnnouncementRow(
  row: readonly (string | number | Date | null)[],
  headerIndex: Record<string, number>,
  mapping: ColumnMapping
): boolean {
  const nameCol = mapping.businessName !== null ? headerIndex[mapping.businessName] : undefined
  const addressCol =
    (mapping.addressRoad !== null ? headerIndex[mapping.addressRoad] : undefined) ??
    (mapping.addressLot !== null ? headerIndex[mapping.addressLot] : undefined)

  const nameValue = nameCol !== undefined ? row[nameCol] : undefined
  const addressValue = addressCol !== undefined ? row[addressCol] : undefined

  const nameEmpty = nameValue === null || nameValue === undefined || nameValue === ""
  const addressEmpty = addressValue === null || addressValue === undefined || addressValue === ""

  const firstCell = row[0]
  const firstCellIsLongSentence = typeof firstCell === "string" && firstCell.trim().length >= 15

  return nameEmpty && addressEmpty && firstCellIsLongSentence
}
