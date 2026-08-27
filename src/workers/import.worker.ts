/// <reference lib="webworker" />

import { readSheet } from "read-excel-file/web-worker"

import { detectAndDecodeText } from "@/features/importer/encoding"
import { parseCsvText } from "@/features/importer/parse-csv"
import { processRows, type RawCell } from "@/features/importer/process-rows"
import type { ColumnMapping } from "@/features/importer/types"
import {
  MAX_FILE_SIZE_BYTES,
  MAX_ROWS,
  type ImportWorkerRequest,
  type ImportWorkerResponse,
} from "@/features/importer/worker-messages"

async function hashFile(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", buffer)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
}

async function parseFile(
  file: File,
  manualMapping?: Partial<ColumnMapping>
): Promise<ImportWorkerResponse> {
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return { type: "ERROR", message: "파일 크기가 50MB를 초과합니다." }
  }

  const lowerName = file.name.toLowerCase()
  const buffer = await file.arrayBuffer()
  const fileHash = await hashFile(buffer)

  let rows: RawCell[][]

  if (lowerName.endsWith(".csv")) {
    const { text } = detectAndDecodeText(buffer)
    rows = parseCsvText(text)
  } else if (lowerName.endsWith(".xlsx")) {
    // PRODUCT_SPEC.md 6.1: 1차 시트만 기본 분석. read-excel-file은 sheet=1이 첫 번째 시트다.
    rows = (await readSheet(new Blob([buffer]), 1)) as RawCell[][]
  } else if (lowerName.endsWith(".xls")) {
    return { type: "ERROR", message: ".xls는 지원하지 않습니다. .xlsx로 다시 저장해 주세요." }
  } else {
    return { type: "ERROR", message: "지원하지 않는 파일 형식입니다. .csv 또는 .xlsx만 업로드할 수 있습니다." }
  }

  if (rows.length > MAX_ROWS + 2) {
    return { type: "ERROR", message: `최대 ${MAX_ROWS.toLocaleString()}행까지 업로드할 수 있습니다.` }
  }

  const result = processRows(rows, { manualMapping })
  return { type: "SUCCESS", result, fileHash }
}

self.onmessage = async (event: MessageEvent<ImportWorkerRequest>) => {
  if (event.data.type !== "PARSE") return

  try {
    const response = await parseFile(event.data.file, event.data.manualMapping)
    self.postMessage(response satisfies ImportWorkerResponse)
  } catch (error) {
    self.postMessage({
      type: "ERROR",
      message: error instanceof Error ? error.message : "파일을 처리하는 중 오류가 발생했습니다.",
    } satisfies ImportWorkerResponse)
  }
}
