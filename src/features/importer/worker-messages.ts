import type { ColumnMapping, ProcessRowsResult } from "./types"

export const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024
export const MAX_ROWS = 100_000

export interface ImportWorkerRequest {
  type: "PARSE"
  file: File
  /** 자동인식 실패 후 사용자가 드롭다운으로 직접 지정한 매핑. */
  manualMapping?: Partial<ColumnMapping>
}

export type ImportWorkerResponse =
  | { type: "SUCCESS"; result: ProcessRowsResult; fileHash: string }
  | { type: "ERROR"; message: string }
