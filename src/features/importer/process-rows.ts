import { autoMapColumns, findUnmatchedRequiredFields } from "./header-mapping"
import { isAnnouncementRow } from "./detect-announcement-row"
import { normalizeBusinessName } from "./normalize-name"
import { normalizePhone } from "./normalize-phone"
import { normalizeDate } from "./normalize-date"
import { normalizeAddress } from "./normalize-address"
import type { ColumnMapping, NormalizedBusinessRow, ProcessRowsResult, RawCell, RowError } from "./types"

export type { RawCell }

function buildHeaderIndex(headerRow: readonly RawCell[]): Record<string, number> {
  const index: Record<string, number> = {}
  headerRow.forEach((cell, i) => {
    const text = typeof cell === "string" ? cell.trim() : ""
    if (text !== "" && !(text in index)) index[text] = i
  })
  return index
}

function getCell(
  row: readonly RawCell[],
  headerIndex: Record<string, number>,
  headerName: string | null
): RawCell {
  if (headerName === null) return null
  const i = headerIndex[headerName]
  return i === undefined ? null : row[i]
}

function cellToText(cell: RawCell): string | null {
  if (cell === null || cell === undefined) return null
  const text = String(cell).trim()
  return text === "" ? null : text
}

export interface ProcessRowsOptions {
  now?: Date
  /**
   * 자동인식에 실패한 필드를 사용자가 드롭다운으로 직접 매칭한 값.
   * 지정한 필드는 자동인식 결과보다 우선한다.
   */
  manualMapping?: Partial<ColumnMapping>
}

/**
 * QDB CSV/XLSX를 이미 셀 배열로 파싱한 결과(rows)를 받아 컬럼 자동매핑(또는 수동매핑),
 * 안내문구 행 스킵, 필드별 정규화를 수행하는 순수함수.
 * 파일 형식(csv/xlsx)이나 실행 환경(브라우저/Node)에 의존하지 않는다.
 */
export function processRows(
  rows: readonly RawCell[][],
  options: ProcessRowsOptions = {}
): ProcessRowsResult {
  const now = options.now ?? new Date()

  if (rows.length === 0) {
    const mapping = autoMapColumns([])
    return {
      columnMapping: mapping,
      headerRow: [],
      unmatchedRequiredFields: findUnmatchedRequiredFields(mapping),
      rows: [],
      errors: [],
      totalDataRows: 0,
      skippedAnnouncementRow: false,
    }
  }

  const headerCells = rows[0]
  const headerIndex = buildHeaderIndex(headerCells)
  const headerText = Object.keys(headerIndex)
  const columnMapping: ColumnMapping = { ...autoMapColumns(headerCells), ...options.manualMapping }
  const unmatchedRequiredFields = findUnmatchedRequiredFields(columnMapping)

  if (unmatchedRequiredFields.length > 0) {
    return {
      columnMapping,
      headerRow: headerText,
      unmatchedRequiredFields,
      rows: [],
      errors: [],
      totalDataRows: Math.max(rows.length - 1, 0),
      skippedAnnouncementRow: false,
    }
  }

  let dataStartIndex = 1
  let skippedAnnouncementRow = false
  if (rows.length > 1 && isAnnouncementRow(rows[1], headerIndex, columnMapping)) {
    dataStartIndex = 2
    skippedAnnouncementRow = true
  }

  const parsedRows: NormalizedBusinessRow[] = []
  const errors: RowError[] = []

  for (let i = dataStartIndex; i < rows.length; i++) {
    const row = rows[i]
    const sourceRowIndex = i + 1 // 1-based, 헤더=1행 기준 실제 파일 행 번호

    const businessNameRaw = cellToText(getCell(row, headerIndex, columnMapping.businessName))
    if (businessNameRaw === null) {
      errors.push({ sourceRowIndex, reason: "필수 항목 누락: 업체명" })
      continue
    }

    const industryNameRaw = cellToText(getCell(row, headerIndex, columnMapping.industryName))
    if (industryNameRaw === null) {
      errors.push({ sourceRowIndex, reason: "필수 항목 누락: 업종" })
      continue
    }

    const addressRoadRaw = cellToText(getCell(row, headerIndex, columnMapping.addressRoad))
    const addressLotRaw = cellToText(getCell(row, headerIndex, columnMapping.addressLot))
    if (addressRoadRaw === null && addressLotRaw === null) {
      errors.push({ sourceRowIndex, reason: "필수 항목 누락: 주소" })
      continue
    }

    const openedAtCell = getCell(row, headerIndex, columnMapping.openedAt)
    const openedAtRaw = typeof openedAtCell === "string" ? openedAtCell : openedAtCell
    const openedAtResult = normalizeDate(
      openedAtRaw === null ? null : (openedAtRaw as string | number | Date),
      now
    )
    if (openedAtResult.value === null) {
      errors.push({ sourceRowIndex, reason: `등록일 오류: ${openedAtResult.error}` })
      continue
    }

    const phoneCell = getCell(row, headerIndex, columnMapping.phone)
    const phone = normalizePhone(typeof phoneCell === "string" || typeof phoneCell === "number" ? phoneCell : null)

    const name = normalizeBusinessName(businessNameRaw)
    const address = normalizeAddress({ addressRoad: addressRoadRaw, addressLot: addressLotRaw })

    const businessNoRaw = cellToText(getCell(row, headerIndex, columnMapping.businessNo))
    const businessStatusRaw = cellToText(getCell(row, headerIndex, columnMapping.businessStatus))

    parsedRows.push({
      sourceRowIndex,
      businessName: name.raw,
      normalizedName: name.normalized,
      isNameMasked: name.isMasked,
      industryName: industryNameRaw,
      phoneRaw: phone.raw,
      phoneNormalized: phone.normalized,
      isPhoneMasked: phone.isMasked,
      addressRaw: address.raw,
      addressNormalized: address.normalized,
      isAddressMasked: address.isMasked,
      isRoadAddress: address.isRoadAddress,
      province: address.province,
      city: address.city,
      district: address.district,
      dong: address.dong,
      openedAt: openedAtResult.value,
      openedAtSource: "PORTAL_REGISTERED_AT",
      businessNo: businessNoRaw,
      sourceStatus: businessStatusRaw,
    })
  }

  return {
    columnMapping,
    headerRow: headerText,
    unmatchedRequiredFields: [],
    rows: parsedRows,
    errors,
    totalDataRows: rows.length - dataStartIndex,
    skippedAnnouncementRow,
  }
}
