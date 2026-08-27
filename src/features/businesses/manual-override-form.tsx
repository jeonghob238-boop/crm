"use client"

import { useState, useTransition } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { setManualOverride } from "./actions"

/**
 * PRODUCT_SPEC.md 8.2/21.1: 수동 포함은 자동 제외보다, 수동 제외는 높은 점수보다 우선한다.
 * 추천규칙과 마찬가지로 ADMIN만 조정할 수 있게 한다(설정→추천규칙 화면과 동일한 권한 경계).
 */
export function ManualOverrideForm({
  businessId,
  isOverridden,
  overrideReason,
}: {
  businessId: string
  isOverridden: boolean
  overrideReason: string | null
}) {
  const [isPending, startTransition] = useTransition()
  const [reason, setReason] = useState("")

  function handle(include: boolean) {
    if (!reason.trim()) return
    startTransition(async () => {
      await setManualOverride({ businessId, include, reason: reason.trim() })
    })
  }

  return (
    <div className="grid gap-2">
      {isOverridden && (
        <p className="text-xs text-muted-foreground">
          현재 수동 처리됨{overrideReason ? `: ${overrideReason}` : ""}
        </p>
      )}
      <Input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="수동 처리 사유"
        className="text-sm"
      />
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={isPending || !reason.trim()}
          onClick={() => handle(true)}
        >
          수동 포함
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={isPending || !reason.trim()}
          onClick={() => handle(false)}
        >
          수동 제외
        </Button>
      </div>
    </div>
  )
}
