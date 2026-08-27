"use client"

import { useMemo, useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"

import { GradeBadge } from "@/components/businesses/grade-badge"
import { CallButton, CopyAddressButton, MapButton } from "@/components/businesses/quick-actions"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { logCallOutcome, type CallOutcome } from "@/features/businesses/actions"
import { DncButton } from "@/features/businesses/dnc-button"
import type { RecommendationReason } from "@/types/domain"

const OUTCOME_BUTTONS: { outcome: CallOutcome; label: string }[] = [
  { outcome: "MISSED", label: "부재" },
  { outcome: "CONNECTED", label: "통화완료" },
  { outcome: "INTERESTED", label: "관심" },
  { outcome: "CALLBACK", label: "재통화" },
  { outcome: "HOLD", label: "보류" },
  { outcome: "REJECTED", label: "거절" },
]

export interface CallQueueItem {
  id: string
  businessName: string
  industryName: string
  addressRaw: string
  phoneRaw: string | null
  phoneNormalized: string | null
  openedAt: string | null
  score: number
  grade: "A" | "B" | "C" | "EXCLUDED"
  reasons: RecommendationReason[]
}

export function CallFocusMode({ queue }: { queue: CallQueueItem[] }) {
  const router = useRouter()
  const [memo, setMemo] = useState("")
  const [isPending, startTransition] = useTransition()
  const [done, setDone] = useState<Set<string>>(new Set())

  const remaining = useMemo(() => queue.filter((q) => !done.has(q.id)), [queue, done])
  const current = remaining[0]

  function advance(businessId: string) {
    setDone((prev) => new Set(prev).add(businessId))
    setMemo("")
  }

  function handleOutcome(outcome: CallOutcome) {
    if (!current) return
    startTransition(async () => {
      await logCallOutcome({ businessId: current.id, outcome, memo: memo || undefined })
      advance(current.id)
      router.refresh()
    })
  }

  if (!current) {
    return (
      <Card>
        <CardContent className="p-10 text-center text-sm text-muted-foreground">
          오늘 콜 대기열이 비어 있습니다. 추천후보에서 업체를 콜 대기열에 담아 주세요.
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardContent className="grid gap-4 p-6">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>남은 콜 {remaining.length}건</span>
          <GradeBadge grade={current.grade} />
        </div>

        <div>
          <h2 className="text-lg font-semibold">{current.businessName}</h2>
          <p className="text-sm text-muted-foreground">
            {current.industryName} · 개업 {current.openedAt ?? "-"} · {current.score}점
          </p>
          <p className="text-sm">{current.addressRaw}</p>
        </div>

        {current.reasons.length > 0 && (
          <ul className="grid gap-0.5 text-xs text-muted-foreground">
            {current.reasons.slice(0, 3).map((reason, i) => (
              <li key={i}>· {reason.label}</li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap gap-2">
          <CallButton phone={current.phoneNormalized} />
          <CopyAddressButton address={current.addressRaw} />
          <MapButton address={current.addressRaw} />
        </div>

        <Textarea
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          placeholder="통화 메모"
          rows={2}
        />

        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {OUTCOME_BUTTONS.map(({ outcome, label }) => (
            <Button
              key={outcome}
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => handleOutcome(outcome)}
              className="min-h-11"
            >
              {label}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2 border-t pt-4">
          <Button
            type="button"
            render={<Link href={`/businesses/${current.id}`} />}
            nativeButton={false}
            variant="secondary"
          >
            방문약속 등록하러 가기
          </Button>
          <DncButton businessId={current.id} businessName={current.businessName} />
          <Button type="button" variant="ghost" onClick={() => advance(current.id)}>
            건너뛰기
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
