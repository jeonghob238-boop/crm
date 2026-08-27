export interface NormalizedDate {
  value: string | null
  error: string | null
}

const EXCEL_EPOCH_UTC_MS = Date.UTC(1899, 11, 30)
const MS_PER_DAY = 86400000

function excelSerialToDate(serial: number): Date {
  return new Date(EXCEL_EPOCH_UTC_MS + serial * MS_PER_DAY)
}

function parseDateString(trimmed: string): Date | null {
  // "YYYY-MM-DD[ HH:mm:ss]" — QDB 등록일 형식(분·초 포함)도 날짜부분만 취한다.
  const patterns = [/^(\d{4})-(\d{1,2})-(\d{1,2})/, /^(\d{4})\.(\d{1,2})\.(\d{1,2})/, /^(\d{4})\/(\d{1,2})\/(\d{1,2})/, /^(\d{4})(\d{2})(\d{2})$/]

  for (const pattern of patterns) {
    const match = trimmed.match(pattern)
    if (match) {
      const [, y, mo, d] = match
      return new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)))
    }
  }
  return null
}

/**
 * PRODUCT_SPEC.md 7.2: 최종 저장형식은 YYYY-MM-DD. 다양한 원본 형식(점/슬래시/붙임/엑셀 serial)을
 * 처리하고, 미래 날짜·1900년 이전 날짜는 오류행으로 분류한다.
 */
export function normalizeDate(
  raw: string | number | Date | null | undefined,
  now: Date = new Date()
): NormalizedDate {
  if (raw === null || raw === undefined || raw === "") {
    return { value: null, error: "날짜 없음" }
  }

  let date: Date | null = null

  if (raw instanceof Date) {
    date = raw
  } else if (typeof raw === "number") {
    date = excelSerialToDate(raw)
  } else {
    date = parseDateString(raw.trim())
  }

  if (!date || Number.isNaN(date.getTime())) {
    return { value: null, error: "날짜 형식을 인식할 수 없음" }
  }

  const year = date.getUTCFullYear()
  if (year < 1900) {
    return { value: null, error: "1900년 이전 날짜" }
  }
  if (date.getTime() > now.getTime()) {
    return { value: null, error: "미래 날짜" }
  }

  const yyyy = String(year).padStart(4, "0")
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0")
  const dd = String(date.getUTCDate()).padStart(2, "0")
  return { value: `${yyyy}-${mm}-${dd}`, error: null }
}
