import Papa from "papaparse"

import type { RawCell } from "./process-rows"

/** 이미 인코딩이 확정된 CSV 텍스트를 셀 배열로 파싱한다. 빈 줄은 건너뛴다. */
export function parseCsvText(text: string): RawCell[][] {
  const result = Papa.parse<string[]>(text, { skipEmptyLines: true })
  return result.data
}
