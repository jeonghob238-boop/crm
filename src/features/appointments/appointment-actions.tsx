"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { submitAppointmentUpdate } from "@/features/offline/appointment-sync"

/**
 * PRODUCT_SPEC.md 11.4·15.3: 방문완료·취소와 함께 메모를 남긴다.
 * submitAppointmentUpdate가 오프라인이면 IndexedDB에 큐잉하고, 온라인이면 바로 서버에 반영한다.
 */
export function AppointmentActions({ appointmentId, status }: { appointmentId: string; status: string }) {
  const [isPending, startTransition] = useTransition()
  const [memo, setMemo] = useState("")

  if (status !== "SCHEDULED") return null

  function handle(nextStatus: "COMPLETED" | "CANCELED") {
    startTransition(async () => {
      const result = await submitAppointmentUpdate({
        appointmentId,
        status: nextStatus,
        memo: memo.trim() || undefined,
      })
      if (result.queued) toast(result.message)
    })
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        value={memo}
        onChange={(e) => setMemo(e.target.value)}
        placeholder="방문 메모(선택)"
        className="h-9 w-40"
      />
      <Button
        type="button"
        size="sm"
        variant="secondary"
        disabled={isPending}
        onClick={() => handle("COMPLETED")}
      >
        방문완료
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={isPending}
        onClick={() => handle("CANCELED")}
      >
        취소
      </Button>
    </div>
  )
}
