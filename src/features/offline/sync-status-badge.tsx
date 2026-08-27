"use client"

import { CloudCheck, CloudUpload } from "lucide-react"

import { usePendingSyncCount } from "./sync-flusher"

/** PRODUCT_SPEC.md 11.2: 모바일 오늘 화면의 "동기화 상태" 표시. */
export function SyncStatusBadge() {
  const pending = usePendingSyncCount()

  if (pending === 0) {
    return (
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        <CloudCheck className="size-3.5" aria-hidden="true" />
        저장 완료
      </span>
    )
  }

  return (
    <span className="flex items-center gap-1 text-xs text-amber-600">
      <CloudUpload className="size-3.5" aria-hidden="true" />
      동기화 대기 {pending}건
    </span>
  )
}
