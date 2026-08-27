import { NextResponse } from "next/server"
import { z } from "zod"

import {
  DEFAULT_COUNT,
  DEFAULT_OPENED_WITHIN_DAYS,
  MAX_COUNT,
  MIN_COUNT,
  parseKoreanCommand,
} from "@/features/ai-planner/parse-command"
import { resolveRegion, toBusinessFilter } from "@/features/ai-planner/resolve-region"
import { searchRecommendationCandidates } from "@/features/ai-planner/search-candidates"
import { requireApiRole } from "@/lib/api/require-role"
import { createClient } from "@/lib/supabase/server"

/**
 * AI 추천 (§30.8 `resolve_region` + `search_recommendation_candidates`).
 *
 * 현재는 `AI_API_KEY`가 없어 §30.9의 규칙 기반 parser로 동작한다.
 * 응답의 `mode`가 그 사실을 알려주고, 화면은 `빠른 AI추천`으로 표시한다.
 *
 * §30.2: 업체 사실과 점수는 전부 DB에서 온다. 이 라우트는 아무것도 지어내지 않는다.
 */
export const dynamic = "force-dynamic"

const requestSchema = z.object({
  message: z.string().min(1).max(500),
  /** 화면에서 지역 chip을 눌러 고른 경우. 자연어보다 우선한다. */
  regionOverride: z.string().max(100).nullable().optional(),
  /** 화면의 1~10 선택기. 자연어에 개수가 없을 때 쓴다. */
  countOverride: z.number().int().min(MIN_COUNT).max(MAX_COUNT).nullable().optional(),
})

export async function POST(request: Request) {
  const auth = await requireApiRole(["ADMIN", "CALLER", "FIELD"])
  if (!auth.ok) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = requestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 })
  }

  const supabase = await createClient()
  const command = parseKoreanCommand(parsed.data.message)

  if (command.intent !== "RECOMMEND_BUSINESSES") {
    return NextResponse.json({
      mode: "RULE_BASED",
      state: "NEEDS_CLARIFICATION",
      blocks: [
        {
          type: "text",
          text: "지역과 개수를 알려주세요. 예: 부천 원미구 5곳 추천해줘",
        },
      ],
    })
  }

  /**
   * 문구에 지역이 있으면 그쪽이 이긴다.
   *
   * 화면의 지역 chip은 이전에 눌러둔 상태로 남아 있을 수 있다. chip을 우선하면
   * 인천을 선택해 둔 채 "부천 원미구 5곳"이라고 입력했을 때 인천이 조회된다 —
   * 사용자가 방금 명시한 의도를 오래된 선택이 덮어쓰는 셈이라 뒤집는다.
   * chip은 문구에 지역이 없을 때의 기본값으로만 쓴다.
   */
  const regionQuery = command.regionText ?? parsed.data.regionOverride
  if (!regionQuery) {
    return NextResponse.json({
      mode: "RULE_BASED",
      state: "NEEDS_CLARIFICATION",
      blocks: [{ type: "text", text: "어느 지역을 찾아드릴까요?" }],
    })
  }

  const region = await resolveRegion(supabase, regionQuery)

  // §30.19: 모호하면 임의로 고르지 않고 후보를 보여준다.
  if (region.needsClarification) {
    return NextResponse.json({
      mode: "RULE_BASED",
      state: "NEEDS_CLARIFICATION",
      blocks: [
        { type: "text", text: `'${regionQuery}'은(는) 여러 곳이 있습니다. 어디를 찾으시나요?` },
        {
          type: "quick_actions",
          actions: region.candidates.slice(0, 6).map((candidate) => ({
            label: candidate.displayName,
            value: candidate.displayName,
          })),
        },
      ],
    })
  }

  if (!region.resolved) {
    return NextResponse.json({
      mode: "RULE_BASED",
      state: "NEEDS_CLARIFICATION",
      blocks: [
        { type: "text", text: region.notFoundReason ?? "지역을 찾지 못했습니다." },
      ],
    })
  }

  const filter = toBusinessFilter(region.resolved)
  const count = command.count ?? parsed.data.countOverride ?? DEFAULT_COUNT

  const result = await searchRecommendationCandidates(supabase, {
    workspaceId: auth.context.workspace.workspaceId,
    province: filter.province,
    city: filter.city,
    district: filter.district,
    count,
    openedWithinDays: command.openedWithinDays ?? DEFAULT_OPENED_WITHIN_DAYS,
    minimumGrade: command.minimumGrade === "A_PLUS" ? "A" : (command.minimumGrade as "A" | "B" | null),
    categories: command.categories,
    requirePhone: command.requirePhone,
  })

  const warnings: { type: "warning"; code: string; text: string }[] = []

  // CLAUDE.md: 개수를 조용히 자르지 않고 알린다.
  if (command.requestedCountBeforeClamp !== null) {
    warnings.push({
      type: "warning",
      code: "COUNT_CLAMPED",
      text: `${command.requestedCountBeforeClamp}곳을 요청하셨지만 한 번에 ${MIN_COUNT}~${MAX_COUNT}곳까지 추천합니다.`,
    })
  }

  if (result.cards.length === 0) {
    return NextResponse.json({
      mode: "RULE_BASED",
      state: "SHOWING_RECOMMENDATIONS",
      region: region.resolved,
      blocks: [
        ...warnings,
        {
          type: "text",
          text: `${region.resolved.displayName}에서 조건에 맞는 업체를 찾지 못했습니다. 기간을 늘리거나 등급을 낮춰보세요.`,
        },
      ],
    })
  }

  return NextResponse.json({
    mode: "RULE_BASED",
    state: "SHOWING_RECOMMENDATIONS",
    region: region.resolved,
    criteria: {
      count,
      openedWithinDays: command.openedWithinDays ?? DEFAULT_OPENED_WITHIN_DAYS,
      minimumGrade: command.minimumGrade,
      categories: command.categories,
    },
    eligibleTotal: result.eligibleTotal,
    blocks: [
      ...warnings,
      {
        type: "text",
        text: `${region.resolved.displayName}에서 조건에 맞는 ${result.eligibleTotal.toLocaleString("ko-KR")}곳 중 ${result.cards.length}곳을 골랐습니다.`,
      },
      { type: "recommendation_cards", items: result.cards },
    ],
    alternates: result.alternates,
  })
}
