"use client"

import { useOffline } from "next/offline"
import { WifiOff } from "lucide-react"

/**
 * PRODUCT_SPEC.md 16: 오프라인일 때 상단에 명확한 배너를 표시한다.
 * next.config.ts의 experimental.useOffline과 짝을 이룬다 — 이 값이 true인 동안 대기 중이던
 * 방문완료·메모 등 Server Action은 재연결 시 자동으로 재시도된다(별도 재시도 코드 불필요).
 */
export function OfflineBanner() {
  const isOffline = useOffline()

  if (!isOffline) return null

  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 bg-amber-500 px-4 py-2 text-sm font-medium text-amber-950"
    >
      <WifiOff className="size-4" aria-hidden="true" />
      오프라인 상태입니다. 연결이 복구되면 저장 중이던 내용이 자동으로 전송됩니다.
    </div>
  )
}
