"use client"

/**
 * 방문결과 bottom sheet.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md §13.4, §13.5
 *
 * §13.4의 핵심 요구는 **"도착 후 최대 두 번의 터치로 저장한다"**이다.
 * 그래서 결과 버튼을 누르면 그것만으로 저장된다 — 메모·다음 연락일·적합도는
 * 열어두되 전부 선택이고, 저장을 막지 않는다.
 * (위험 행동 둘만 확인창이 끼어들어 세 번이 되는데, 이건 §13.5가 요구하는 예외다.)
 *
 * §13.5 준수:
 *  - 주요 버튼 최소 48px
 *  - 본문 16px 이상
 *  - 이동 중 오조작을 막는 간격
 *  - 방문금지·폐업확인은 확인창
 *  - 색만으로 구분하지 않고 글자 병행
 */

import { useState, useTransition } from "react"
import { AlertTriangle, Check, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

import { recordVisitResult } from "./actions"
import { effectOf, OUTCOME_LABEL, OUTCOME_ORDER, type VisitOutcome } from "./visit-outcome"

/**
 * 결과별 색. §13.5에 따라 색은 **보조 수단**이고 라벨이 항상 함께 나온다.
 * 바깥 햇빛에서도 읽히도록 명암대비를 충분히 준다.
 */
const OUTCOME_STYLE: Record<VisitOutcome, string> = {
  INTERESTED: "border-emerald-600/40 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300",
  QUOTE_REQUESTED: "border-emerald-600/40 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300",
  REVISIT_REQUIRED: "border-sky-600/40 bg-sky-600/10 text-sky-800 dark:text-sky-300",
  ABSENT: "border-muted-foreground/30 bg-muted text-foreground",
  REJECTED: "border-orange-600/40 bg-orange-600/10 text-orange-800 dark:text-orange-300",
  ADDRESS_ERROR: "border-amber-600/40 bg-amber-600/10 text-amber-800 dark:text-amber-300",
  CLOSED_CONFIRMED: "border-destructive/40 bg-destructive/10 text-destructive",
  DO_NOT_VISIT: "border-destructive/50 bg-destructive/15 text-destructive font-semibold",
}

export function VisitResultSheet({
  open,
  onOpenChange,
  businessId,
  businessName,
  routeStopId,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  businessId: string
  businessName: string
  routeStopId?: string
  onSaved?: () => void
}) {
  const [memo, setMemo] = useState("")
  const [nextActionAt, setNextActionAt] = useState("")
  const [rating, setRating] = useState<number | null>(null)
  const [pendingConfirm, setPendingConfirm] = useState<VisitOutcome | null>(null)
  const [isPending, startTransition] = useTransition()

  function reset() {
    setMemo("")
    setNextActionAt("")
    setRating(null)
    setPendingConfirm(null)
  }

  function submit(outcome: VisitOutcome) {
    startTransition(async () => {
      const result = await recordVisitResult({
        businessId,
        outcome,
        memo: memo.trim() || undefined,
        nextActionAt: nextActionAt || undefined,
        rating: rating ?? undefined,
        routeStopId,
      })

      if (result.ok) {
        toast.success(`${OUTCOME_LABEL[outcome]}(으)로 기록했습니다`)
        reset()
        onOpenChange(false)
        onSaved?.()
      } else {
        toast.error(result.error)
      }
    })
  }

  function handleOutcome(outcome: VisitOutcome) {
    // §13.5: 되돌리기 어려운 행동은 확인창을 거친다.
    if (effectOf(outcome).requiresConfirmation) {
      setPendingConfirm(outcome)
      return
    }
    submit(outcome)
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[90dvh] overflow-y-auto">
        <SheetHeader className="text-left">
          <SheetTitle className="text-base">{businessName}</SheetTitle>
          <p className="text-sm text-muted-foreground">방문결과를 선택하면 바로 저장됩니다</p>
        </SheetHeader>

        {pendingConfirm ? (
          <ConfirmStep
            outcome={pendingConfirm}
            isPending={isPending}
            onCancel={() => setPendingConfirm(null)}
            onConfirm={() => submit(pendingConfirm)}
          />
        ) : (
          <div className="space-y-4 px-4 pb-6">
            {/* 결과 버튼 — 한 번의 터치로 저장된다 */}
            <div className="grid grid-cols-2 gap-2">
              {OUTCOME_ORDER.map((outcome) => (
                <button
                  key={outcome}
                  type="button"
                  disabled={isPending}
                  onClick={() => handleOutcome(outcome)}
                  className={cn(
                    // §13.5: 최소 48px, 본문 16px
                    "min-h-14 rounded-xl border-2 px-3 text-base font-medium",
                    "disabled:opacity-50",
                    OUTCOME_STYLE[outcome],
                  )}
                >
                  {effectOf(outcome).requiresConfirmation && (
                    <AlertTriangle className="mr-1 inline size-4" aria-hidden="true" />
                  )}
                  {OUTCOME_LABEL[outcome]}
                </button>
              ))}
            </div>

            {/* 아래는 전부 선택. 저장을 막지 않는다(§13.4 두 번 터치 규칙). */}
            <details className="rounded-lg border">
              <summary className="min-h-12 cursor-pointer px-3 py-3 text-base">
                메모·다음 연락일·적합도 추가 (선택)
              </summary>

              <div className="space-y-4 border-t p-3">
                <div className="space-y-1.5">
                  <label htmlFor="visit-memo" className="text-sm font-medium">
                    메모
                  </label>
                  <Textarea
                    id="visit-memo"
                    value={memo}
                    onChange={(event) => setMemo(event.target.value)}
                    placeholder="현장에서 확인한 내용"
                    rows={3}
                    className="text-base"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="visit-next" className="text-sm font-medium">
                    다음 연락일
                  </label>
                  <input
                    id="visit-next"
                    type="date"
                    value={nextActionAt}
                    onChange={(event) => setNextActionAt(event.target.value)}
                    className="min-h-12 w-full rounded-lg border border-input bg-background px-3 text-base"
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="text-sm font-medium">현장 적합도</span>
                  <div className="flex gap-2">
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={rating === value}
                        aria-label={`적합도 ${value}점`}
                        onClick={() => setRating(rating === value ? null : value)}
                        className={cn(
                          "min-h-12 flex-1 rounded-lg border-2 text-base",
                          rating === value
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-input",
                        )}
                      >
                        {value}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </details>

            {isPending && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                저장 중…
              </p>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}

/** §13.5: 방문금지·폐업확인 확인창. 무엇이 일어나는지 명확히 알린다. */
function ConfirmStep({
  outcome,
  isPending,
  onCancel,
  onConfirm,
}: {
  outcome: VisitOutcome
  isPending: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  const effect = effectOf(outcome)

  const consequences = [
    effect.setDoNotCall ? "이후 모든 연락·방문 목록에서 제외됩니다" : null,
    effect.setExcluded ? "추천과 동선에 다시 나타나지 않습니다" : null,
    "되돌리려면 관리자가 직접 해제해야 합니다",
  ].filter((item): item is string => item !== null)

  return (
    <div className="space-y-4 px-4 pb-6">
      <div className="flex items-start gap-2 rounded-lg border-2 border-destructive/40 bg-destructive/10 p-3">
        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
        <div className="space-y-1">
          <p className="text-base font-semibold text-destructive">
            {OUTCOME_LABEL[outcome]}(으)로 기록할까요?
          </p>
          <ul className="space-y-0.5 text-sm text-muted-foreground">
            {consequences.map((item) => (
              <li key={item}>· {item}</li>
            ))}
          </ul>
        </div>
      </div>

      <div className="flex gap-2">
        <Button variant="outline" className="min-h-14 flex-1 text-base" onClick={onCancel} disabled={isPending}>
          취소
        </Button>
        <Button
          variant="destructive"
          className="min-h-14 flex-1 text-base"
          onClick={onConfirm}
          disabled={isPending}
        >
          {isPending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Check className="size-4" aria-hidden="true" />
          )}
          {OUTCOME_LABEL[outcome]}
        </Button>
      </div>
    </div>
  )
}
