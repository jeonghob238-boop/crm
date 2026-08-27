"use client"

import { useCallback, useEffect, useRef } from "react"

import type { ColumnMapping } from "./types"
import type { ImportWorkerRequest, ImportWorkerResponse } from "./worker-messages"

/**
 * QDB 파일 파싱을 Web Worker에서 실행해 대용량 XLSX 처리 중 화면이 멈추지 않게 한다
 * (PRODUCT_SPEC.md 6.1).
 */
export function useImportWorker() {
  const workerRef = useRef<Worker | null>(null)

  useEffect(() => {
    const worker = new Worker(new URL("../../workers/import.worker.ts", import.meta.url), {
      type: "module",
    })
    workerRef.current = worker
    return () => worker.terminate()
  }, [])

  const parseFile = useCallback((file: File, manualMapping?: Partial<ColumnMapping>) => {
    return new Promise<ImportWorkerResponse>((resolve, reject) => {
      const worker = workerRef.current
      if (!worker) {
        reject(new Error("파일 처리기가 아직 준비되지 않았습니다."))
        return
      }

      const handleMessage = (event: MessageEvent<ImportWorkerResponse>) => {
        worker.removeEventListener("message", handleMessage)
        resolve(event.data)
      }
      worker.addEventListener("message", handleMessage)

      const request: ImportWorkerRequest = { type: "PARSE", file, manualMapping }
      worker.postMessage(request)
    })
  }, [])

  return { parseFile }
}
