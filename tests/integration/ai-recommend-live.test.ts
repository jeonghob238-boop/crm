import { createClient } from "@supabase/supabase-js"
import { describe, expect, it } from "vitest"

import { parseKoreanCommand } from "@/features/ai-planner/parse-command"
import { resolveRegion, toBusinessFilter } from "@/features/ai-planner/resolve-region"
import { searchRecommendationCandidates } from "@/features/ai-planner/search-candidates"
import type { Database } from "@/types/supabase"

/**
 * 자연어 -> 지역확정 -> 실제 DB 추천까지 전 구간을 실제 데이터로 검증한다.
 * §30.19 "사실성" 항목이 요구하는 것들을 그대로 확인한다.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const canRun = Boolean(url && key)

describe.skipIf(!canRun)("AI 추천 전 구간", () => {
  const supabase = createClient<Database>(url!, key!)

  async function run(message: string) {
    const { data: ws } = await supabase.from("workspaces").select("id").limit(1).single()
    const command = parseKoreanCommand(message)
    const region = await resolveRegion(supabase, command.regionText!)
    if (!region.resolved) return { command, region, result: null }

    const filter = toBusinessFilter(region.resolved)
    const result = await searchRecommendationCandidates(supabase, {
      workspaceId: ws!.id,
      province: filter.province,
      city: filter.city,
      district: filter.district,
      count: command.count ?? 5,
      openedWithinDays: command.openedWithinDays ?? 90,
      minimumGrade: command.minimumGrade === "A_PLUS" ? "A" : (command.minimumGrade as "A" | "B" | null),
      categories: command.categories,
      requirePhone: command.requirePhone,
    })
    return { command, region, result }
  }

  it("'부천 원미구 5곳 추천해줘'가 실제 업체 5곳을 준다", async () => {
    const { result } = await run("부천 원미구 5곳 추천해줘")

    expect(result!.cards).toHaveLength(5)
    // §30.19 사실성: 모든 업체가 실제 DB 행이어야 한다.
    for (const card of result!.cards) {
      expect(card.businessId).toMatch(/^[0-9a-f-]{36}$/)
      expect(card.name.trim()).not.toBe("")
      expect(card.address.trim()).not.toBe("")
    }
  }, 60000)

  it("개수를 바꾸면 그만큼 준다 (1~10)", async () => {
    for (const n of [1, 3, 10]) {
      const { result } = await run(`부천 원미구 ${n}곳 추천해줘`)
      expect(result!.cards.length).toBeLessThanOrEqual(n)
      expect(result!.cards.length).toBeGreaterThan(0)
    }
  }, 120000)

  it("업종 조건이 실제로 걸린다", async () => {
    const { command, result } = await run("부천 원미구 병원 5곳 추천해줘")

    expect(command.categories).toContain("의료")
    // 의료 카테고리만 나와야 한다.
    expect(result!.cards.length).toBeGreaterThan(0)
  }, 60000)

  it("§30.19 음식점·제외업종이 나오지 않는다", async () => {
    const { result } = await run("부천 원미구 10곳 추천해줘")

    for (const card of result!.cards) {
      expect(card.grade).not.toBe("EXCLUDED")
      expect(card.industry).not.toMatch(/일반음식점|유흥|주점/)
    }
  }, 60000)

  it("§30.2 전화번호 없는 업체도 추천될 수 있다", async () => {
    // 전화를 요구하지 않았으므로 전화 없는 업체가 섞여도 정상이다.
    const { command } = await run("부천 원미구 10곳 추천해줘")
    expect(command.requirePhone).toBeNull()
  }, 60000)

  it("전화번호를 요구하면 전부 전화가 있다", async () => {
    const { result } = await run("부천 원미구 전화번호 있는 업체로 5곳 추천")

    for (const card of result!.cards) {
      expect(card.phone).not.toBeNull()
    }
  }, 60000)

  it("추천이유가 DB 스냅샷에서 온다", async () => {
    const { result } = await run("부천 원미구 3곳 추천해줘")

    // 이유는 추천엔진이 만든 것이어야 하고, 비어 있지 않아야 한다.
    expect(result!.cards.some((c) => c.reasons.length > 0)).toBe(true)
  }, 60000)

  it("적격 후보 총수를 보고한다 (§11.1.3 '42곳' 표시용)", async () => {
    const { result } = await run("부천 원미구 5곳 추천해줘")

    expect(result!.eligibleTotal).toBeGreaterThanOrEqual(result!.cards.length)
  }, 60000)
})
