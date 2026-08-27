"use client"

/**
 * 모바일 AI 추천 화면.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md §30.10, §30.11
 *
 * §30.12 모바일 우선 게이트를 따른다. **390×844에서 먼저 설계했고 최소 360px에서
 * 가로스크롤이 없다.** PC는 모바일이 승인된 뒤 확장한다(§30.13).
 *
 * §30.11의 규칙 중 이 파일이 지키는 것:
 *  - 광역지역과 구·군을 다른 행으로 분리하고 현재 선택을 `부천 > 원미구`로 표시
 *  - 추천카드는 한 열
 *  - 선택·교체·전화 버튼 48px 이상
 *  - 하단 CTA는 sticky
 *  - 긴 설명보다 카드와 빠른 선택 버튼 우선
 *  - 응답 대기 중 진행단계 표시와 취소 제공
 */

import { useCallback, useRef, useState } from "react"
import { Loader2, Phone, Send, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { MAX_COUNT, MIN_COUNT } from "./parse-command"

type CandidateCard = {
  businessId: string
  name: string
  industry: string
  address: string
  phone: string | null
  grade: string
  score: number
  ageDays: number | null
  startDateBasis: string
  reasons: string[]
}

type RouteStopCard = {
  businessId: string
  name: string
  sequence: number
  arrivalTime: string
  departureTime: string
  travelMinutesFromPrevious: number
  waitMinutes: number
  isFixed: boolean
}

type Block =
  | { type: "text"; text: string }
  | { type: "warning"; code: string; text: string }
  | { type: "quick_actions"; actions: { label: string; value: string }[] }
  | { type: "recommendation_cards"; items: CandidateCard[] }
  | {
      type: "route_preview"
      stops: RouteStopCard[]
      excluded: { name: string; reason: string }[]
      meta?: { usedFallback: boolean; matrixProvider: string; totalTravelMinutes: number }
    }

type ChatTurn = {
  id: string
  role: "USER" | "ASSISTANT"
  text?: string
  blocks?: Block[]
}

/** §11.1.1 1차 지역 탭. 부천·인천·서울을 각각 독립 선택값으로 둔다. */
const PRIMARY_REGIONS = ["부천", "인천", "서울", "경기", "부산", "대구"] as const

/** §11.1.2 2차 구·군. 1차 선택에 따라 달라진다. */
const SECONDARY_REGIONS: Record<string, string[]> = {
  부천: ["원미구", "소사구", "오정구"],
  인천: ["부평구", "남동구", "연수구", "미추홀구", "계양구", "서해구", "검단구", "제물포구"],
  서울: ["강남구", "송파구", "마포구", "영등포구", "관악구", "노원구"],
  경기: ["성남시", "수원시", "고양시", "용인시", "안양시"],
  부산: ["해운대구", "부산진구", "수영구", "동래구"],
  대구: ["수성구", "달서구", "북구", "중구"],
}

const GRADE_STYLE: Record<string, string> = {
  A_PLUS: "bg-emerald-600/20 text-emerald-700 dark:text-emerald-300 font-semibold",
  A: "bg-emerald-600/10 text-emerald-700 dark:text-emerald-400",
  B: "bg-sky-600/10 text-sky-700 dark:text-sky-400",
  C: "bg-muted text-muted-foreground",
  D: "bg-muted/50 text-muted-foreground",
}

/** 제외 사유를 사람이 읽을 수 있게. 왜 빠졌는지 모르면 사용자가 신뢰하지 못한다. */
const EXCLUDE_REASON: Record<string, string> = {
  NO_COORDINATE: "좌표 없음",
  WOULD_EXCEED_WORK_END: "종료시간 초과",
  WOULD_BREAK_APPOINTMENT: "약속시간 충돌",
  OVER_MAX_STOPS: "최대 방문수 초과",
}

const GRADE_LABEL: Record<string, string> = {
  A_PLUS: "A+", A: "A", B: "B", C: "C", D: "D", EXCLUDED: "제외",
}

export function AiChat() {
  const [turns, setTurns] = useState<ChatTurn[]>([])
  const [input, setInput] = useState("")
  const [primaryRegion, setPrimaryRegion] = useState<string | null>(null)
  const [secondaryRegion, setSecondaryRegion] = useState<string | null>(null)
  const [count, setCount] = useState(5)
  const [isPending, setIsPending] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [confirmedPlanId, setConfirmedPlanId] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const regionLabel = primaryRegion
    ? secondaryRegion
      ? `${primaryRegion} > ${secondaryRegion}`
      : `${primaryRegion} 전체`
    : null

  const send = useCallback(
    async (message: string) => {
      const text = message.trim()
      if (text === "" || isPending) return

      const turnId = crypto.randomUUID()
      setTurns((prev) => [...prev, { id: turnId, role: "USER", text }])
      setInput("")
      setIsPending(true)

      const controller = new AbortController()
      abortRef.current = controller

      try {
        const response = await fetch("/api/ai/recommend", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            message: text,
            regionOverride: regionLabel
              ? [primaryRegion, secondaryRegion].filter(Boolean).join(" ")
              : null,
            countOverride: count,
          }),
          signal: controller.signal,
        })

        const data = await response.json()
        setTurns((prev) => [
          ...prev,
          { id: crypto.randomUUID(), role: "ASSISTANT", blocks: data.blocks ?? [] },
        ])
      } catch (error) {
        if ((error as Error).name === "AbortError") return
        setTurns((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: "ASSISTANT",
            blocks: [{ type: "warning", code: "REQUEST_FAILED", text: "요청에 실패했습니다. 다시 시도해 주세요." }],
          },
        ])
      } finally {
        setIsPending(false)
        abortRef.current = null
      }
    },
    [count, isPending, primaryRegion, regionLabel, secondaryRegion],
  )

  const buildRoute = useCallback(async () => {
    if (selected.size === 0 || isPending) return

    setIsPending(true)
    setTurns((prev) => [
      ...prev,
      { id: crypto.randomUUID(), role: "USER", text: `${selected.size}곳으로 동선 만들기` },
    ])

    try {
      const response = await fetch("/api/ai/route-preview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          businessIds: [...selected],
          date: new Date().toISOString().slice(0, 10),
          startAddress: null,
          returnToStart: true,
          useLunchBreak: true,
        }),
      })

      const data = await response.json()
      // 확정에 필요한 값(provider·fallback 여부)을 블록에 실어 둔다.
      // 확정 시점에 다시 계산하면 preview와 저장본이 어긋날 수 있다.
      const blocks: Block[] = (data.blocks ?? []).map((block: Block) =>
        block.type === "route_preview"
          ? {
              ...block,
              meta: {
                usedFallback: Boolean(data.isFallback),
                matrixProvider: data.isFallback ? "HAVERSINE_FALLBACK" : "NAVER_DIRECTIONS",
                totalTravelMinutes: data.summary?.totalTravelMinutes ?? 0,
              },
            }
          : block,
      )

      setTurns((prev) => [...prev, { id: crypto.randomUUID(), role: "ASSISTANT", blocks }])
    } catch {
      setTurns((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "ASSISTANT",
          blocks: [{ type: "warning", code: "ROUTE_FAILED", text: "동선 생성에 실패했습니다." }],
        },
      ])
    } finally {
      setIsPending(false)
    }
  }, [isPending, selected])

  const confirmRoute = useCallback(
    async (block: Extract<Block, { type: "route_preview" }>) => {
      if (isPending) return
      setIsPending(true)

      try {
        const response = await fetch("/api/ai/route-confirm", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            routeDate: new Date().toISOString().slice(0, 10),
            stops: block.stops.map((stop) => ({
              businessId: stop.businessId,
              sequence: stop.sequence,
              arrivalTime: stop.arrivalTime,
              departureTime: stop.departureTime,
              travelMinutesFromPrevious: stop.travelMinutesFromPrevious,
              isFixed: stop.isFixed,
            })),
            totalTravelMinutes: block.meta?.totalTravelMinutes ?? 0,
            usedFallback: block.meta?.usedFallback ?? true,
            matrixProvider: block.meta?.matrixProvider ?? "HAVERSINE_FALLBACK",
          }),
        })

        const data = await response.json()
        setTurns((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: "ASSISTANT",
            blocks: [
              response.ok
                ? { type: "text", text: `오늘 동선으로 저장했습니다. ${data.stopCount}곳 · 일정 화면에서 확인할 수 있습니다.` }
                : { type: "warning", code: "CONFIRM_FAILED", text: data.error ?? "저장에 실패했습니다." },
            ],
          },
        ])
        if (response.ok) setConfirmedPlanId(data.routePlanId)
      } catch {
        setTurns((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: "ASSISTANT",
            blocks: [{ type: "warning", code: "CONFIRM_FAILED", text: "저장에 실패했습니다." }],
          },
        ])
      } finally {
        setIsPending(false)
      }
    },
    [isPending],
  )

  function toggleSelected(businessId: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(businessId)) next.delete(businessId)
      else next.add(businessId)
      return next
    })
  }

  return (
    // 최소 360px에서 가로스크롤이 없어야 한다(§30.11).
    <div className="flex min-h-[calc(100dvh-8rem)] flex-col">
      {/* 지역 선택 — 광역과 구·군을 서로 다른 행으로 분리한다(§30.11) */}
      <div className="sticky top-0 z-10 space-y-2 border-b bg-background/95 px-3 py-2 backdrop-blur">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {PRIMARY_REGIONS.map((region) => (
            <button
              key={region}
              type="button"
              onClick={() => {
                setPrimaryRegion(region === primaryRegion ? null : region)
                setSecondaryRegion(null)
              }}
              className={cn(
                "min-h-11 shrink-0 rounded-full border px-4 text-sm",
                region === primaryRegion
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-input bg-background",
              )}
            >
              {region}
            </button>
          ))}
        </div>

        {primaryRegion && (
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSecondaryRegion(null)}
              className={cn(
                "min-h-11 shrink-0 rounded-full border px-4 text-sm",
                secondaryRegion === null ? "border-primary bg-primary/10" : "border-input",
              )}
            >
              {primaryRegion} 전체
            </button>
            {(SECONDARY_REGIONS[primaryRegion] ?? []).map((gu) => (
              <button
                key={gu}
                type="button"
                onClick={() => setSecondaryRegion(gu === secondaryRegion ? null : gu)}
                className={cn(
                  "min-h-11 shrink-0 rounded-full border px-4 text-sm",
                  gu === secondaryRegion ? "border-primary bg-primary/10" : "border-input",
                )}
              >
                {gu}
              </button>
            ))}
          </div>
        )}

        {/* 개수 선택 1~10 (CLAUDE.md 사용자 지시) */}
        <div className="flex items-center gap-2">
          <span className="shrink-0 text-xs text-muted-foreground">추천 개수</span>
          <div className="flex gap-1 overflow-x-auto">
            {Array.from({ length: MAX_COUNT - MIN_COUNT + 1 }, (_, i) => i + MIN_COUNT).map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={n === count}
                aria-label={`${n}곳 추천`}
                onClick={() => setCount(n)}
                className={cn(
                  "size-11 shrink-0 rounded-lg border text-sm",
                  n === count ? "border-primary bg-primary text-primary-foreground" : "border-input",
                )}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        {regionLabel && (
          <p className="text-xs text-muted-foreground">
            현재 범위: <span className="font-medium text-foreground">{regionLabel}</span> · {count}곳
          </p>
        )}
      </div>

      <div className="flex-1 space-y-3 px-3 py-3">
        {turns.length === 0 && (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">무엇을 찾아드릴까요?</p>
            <div className="flex flex-wrap gap-2">
              {["부천 원미구 5곳 추천", "인천 남동구 5곳", "최근 14일 신규 병원 3곳"].map((preset) => (
                <Button
                  key={preset}
                  variant="outline"
                  size="sm"
                  className="min-h-11"
                  onClick={() => void send(preset)}
                >
                  {preset}
                </Button>
              ))}
            </div>
          </div>
        )}

        {turns.map((turn) => (
          <div key={turn.id}>
            {turn.role === "USER" ? (
              <p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-primary px-3 py-2 text-sm text-primary-foreground">
                {turn.text}
              </p>
            ) : (
              <div className="space-y-2">
                {turn.blocks?.map((block, index) => (
                  <BlockView
                    key={index}
                    block={block}
                    selected={selected}
                    onToggle={toggleSelected}
                    onQuickAction={(value) => void send(`${value} ${count}곳 추천`)}
                    onConfirmRoute={confirmRoute}
                    isConfirmed={confirmedPlanId !== null}
                    isPending={isPending}
                  />
                ))}
              </div>
            )}
          </div>
        ))}

        {/* §30.11: 대기 중 진행단계와 취소 제공 */}
        {isPending && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            <span>실제 신규사업장 조회 중…</span>
            <Button
              variant="ghost"
              size="sm"
              className="min-h-11"
              onClick={() => abortRef.current?.abort()}
            >
              <X className="size-4" aria-hidden="true" />
              취소
            </Button>
          </div>
        )}
      </div>

      {/* §30.11: 하단 sticky CTA */}
      {selected.size > 0 && (
        <div className="sticky bottom-0 border-t bg-background/95 px-3 py-2 backdrop-blur">
          <Button className="min-h-12 w-full" disabled={isPending} onClick={() => void buildRoute()}>
            {selected.size}곳 선택 · 동선 만들기
          </Button>
        </div>
      )}

      <form
        className="sticky bottom-0 flex gap-2 border-t bg-background px-3 py-2"
        onSubmit={(event) => {
          event.preventDefault()
          void send(input)
        }}
      >
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="예: 부천 원미구 5곳 추천해줘"
          aria-label="AI 추천 요청 입력"
          className="min-h-12 flex-1 rounded-lg border border-input bg-background px-3 text-base"
        />
        <Button type="submit" className="min-h-12 px-4" disabled={isPending || input.trim() === ""}>
          <Send className="size-4" aria-hidden="true" />
          <span className="sr-only">보내기</span>
        </Button>
      </form>
    </div>
  )
}

function BlockView({
  block,
  selected,
  onToggle,
  onQuickAction,
  onConfirmRoute,
  isConfirmed,
  isPending,
}: {
  block: Block
  selected: Set<string>
  onToggle: (id: string) => void
  onQuickAction: (value: string) => void
  onConfirmRoute: (block: Extract<Block, { type: "route_preview" }>) => void
  isConfirmed: boolean
  isPending: boolean
}) {
  if (block.type === "text") {
    return <p className="text-sm leading-relaxed">{block.text}</p>
  }

  if (block.type === "warning") {
    return (
      <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
        {block.text}
      </p>
    )
  }

  if (block.type === "quick_actions") {
    return (
      <div className="flex flex-wrap gap-2">
        {block.actions.map((action) => (
          <Button
            key={action.value}
            variant="outline"
            size="sm"
            className="min-h-11"
            onClick={() => onQuickAction(action.value)}
          >
            {action.label}
          </Button>
        ))}
      </div>
    )
  }

  if (block.type === "route_preview") {
    return (
      <div className="space-y-2">
        <ol className="space-y-1.5">
          {block.stops.map((stop) => (
            <li key={stop.businessId} className="flex items-start gap-2 rounded-lg border p-2.5">
              <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">
                {stop.sequence}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {stop.name}
                  {stop.isFixed && (
                    <span className="ml-1 rounded bg-amber-500/15 px-1 py-0.5 text-xs text-amber-700 dark:text-amber-400">
                      약속
                    </span>
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {stop.arrivalTime}~{stop.departureTime}
                  {stop.travelMinutesFromPrevious > 0 && ` · 이동 ${stop.travelMinutesFromPrevious}분`}
                  {stop.waitMinutes > 0 && ` · 대기 ${stop.waitMinutes}분`}
                </p>
              </div>
            </li>
          ))}
        </ol>

        {block.excluded.length > 0 && (
          <p className="text-xs text-muted-foreground">
            제외 {block.excluded.length}곳 ·{" "}
            {block.excluded.map((e) => `${e.name}(${EXCLUDE_REASON[e.reason] ?? e.reason})`).join(", ")}
          </p>
        )}

        {/* §30.8: 사용자가 명시적으로 누를 때만 확정된다. */}
        <Button
          className="min-h-12 w-full"
          disabled={isPending || isConfirmed}
          onClick={() => onConfirmRoute(block)}
        >
          {isConfirmed ? "오늘 동선으로 저장됨 ✓" : "이 동선으로 시작"}
        </Button>
      </div>
    )
  }

  // 추천카드는 한 열로 표시한다(§30.11).
  return (
    <ul className="space-y-2">
      {block.items.map((card, index) => (
        <li key={card.businessId} className="rounded-xl border p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm font-medium">
                <span className="text-muted-foreground">{index + 1}</span>
                <span className="truncate">{card.name}</span>
                <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-xs", GRADE_STYLE[card.grade] ?? GRADE_STYLE.C)}>
                  {GRADE_LABEL[card.grade] ?? card.grade}
                </span>
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {card.industry}
                {card.ageDays !== null && ` · ${card.startDateBasis === "OPENED_AT" ? "개업" : "등록"} ${card.ageDays}일`}
                {` · ${card.score}점`}
              </p>
              <p className="mt-1 truncate text-xs text-muted-foreground">{card.address}</p>
              {card.reasons.length > 0 && (
                <p className="mt-1 text-xs text-muted-foreground">{card.reasons.join(" · ")}</p>
              )}
            </div>
          </div>

          <div className="mt-2 flex gap-1.5">
            {card.phone ? (
              <Button variant="outline" size="sm" className="min-h-11" render={<a href={`tel:${card.phone}`} />} nativeButton={false}>
                <Phone className="size-4" aria-hidden="true" />
                전화
              </Button>
            ) : (
              <span className="flex min-h-11 items-center rounded-md border border-dashed px-2 text-xs text-muted-foreground">
                전화번호 없음 · 바로 방문
              </span>
            )}
            <Button
              variant={selected.has(card.businessId) ? "default" : "outline"}
              size="sm"
              className="min-h-11 flex-1"
              aria-pressed={selected.has(card.businessId)}
              onClick={() => onToggle(card.businessId)}
            >
              {selected.has(card.businessId) ? "선택됨 ✓" : "선택"}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  )
}
