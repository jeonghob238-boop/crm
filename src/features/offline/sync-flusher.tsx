"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"

import { countPendingMutations, listPendingMutations, removeMutation } from "@/lib/offline/mutation-queue"
import { OFFLINE_QUEUE_CHANGED_EVENT } from "./appointment-sync"

/**
 * PRODUCT_SPEC.md 15.3: 온라인 복귀를 감지해 IndexedDB 대기열을 /api/sync/batch로
 * 일괄 전송한다. 성공한 항목만 로컬 대기열에서 지우고 실패한 항목은 다음 기회에 재시도한다.
 * AppShell에 한 번 마운트해 앱 전역에서 동작하게 한다.
 */
export function SyncFlusher() {
  const router = useRouter()

  const flush = useCallback(async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return

    const pending = await listPendingMutations()
    if (pending.length === 0) return

    const response = await fetch("/api/sync/batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mutations: pending }),
    }).catch(() => null)

    if (!response?.ok) return

    const { results } = (await response.json()) as { results: { mutationId: string; applied: boolean }[] }
    let anyApplied = false
    for (const result of results) {
      if (result.applied) {
        await removeMutation(result.mutationId)
        anyApplied = true
      }
    }
    if (anyApplied) {
      window.dispatchEvent(new CustomEvent("elbe-offline-queue-changed"))
      router.refresh()
    }
  }, [router])

  useEffect(() => {
    void flush()
    window.addEventListener("online", flush)
    return () => window.removeEventListener("online", flush)
  }, [flush])

  return null
}

export function usePendingSyncCount(): number {
  const [count, setCount] = useState(0)

  useEffect(() => {
    let cancelled = false
    const refresh = () => {
      void countPendingMutations().then((n) => {
        if (!cancelled) setCount(n)
      })
    }
    refresh()
    window.addEventListener(OFFLINE_QUEUE_CHANGED_EVENT, refresh)
    return () => {
      cancelled = true
      window.removeEventListener(OFFLINE_QUEUE_CHANGED_EVENT, refresh)
    }
  }, [])

  return count
}
