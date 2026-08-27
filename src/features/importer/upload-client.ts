import type { NormalizedBusinessRow } from "./types"

const BATCH_SIZE = 500

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  if (!response.ok) {
    const payload = await response.json().catch(() => null)
    throw new Error(payload?.error ?? `요청이 실패했습니다 (${response.status})`)
  }
  return response.json() as Promise<T>
}

export async function analyzeImport(input: {
  fileName: string
  fileHash: string
  totalRows: number
}): Promise<{
  importRunId: string
  previousRun: { id: string; created_at: string; inserted_rows: number; updated_rows: number } | null
}> {
  return postJson("/api/imports/analyze", input)
}

export interface UploadProgress {
  sentRows: number
  totalRows: number
  insertedRows: number
  updatedRows: number
}

/** PRODUCT_SPEC.md 6.1: 500행 단위로 서버에 순차 전송한다(진행률 표시, 화면 멈춤 방지). */
export async function uploadNormalizedRows(
  importRunId: string,
  rows: readonly NormalizedBusinessRow[],
  onProgress?: (progress: UploadProgress) => void
): Promise<{ insertedRows: number; updatedRows: number }> {
  let insertedRows = 0
  let updatedRows = 0

  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE)
    const result = await postJson<{ insertedCount: number; updatedCount: number }>(
      `/api/imports/${importRunId}/batches`,
      { rows: batch }
    )
    insertedRows += result.insertedCount
    updatedRows += result.updatedCount

    onProgress?.({
      sentRows: Math.min(i + batch.length, rows.length),
      totalRows: rows.length,
      insertedRows,
      updatedRows,
    })
  }

  return { insertedRows, updatedRows }
}

export async function completeImport(
  importRunId: string,
  errorRows: number
): Promise<{ summary: Record<string, number> }> {
  return postJson(`/api/imports/${importRunId}/complete`, { errorRows })
}
