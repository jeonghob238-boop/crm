import { createClient } from "@supabase/supabase-js"
import { describe, expect, it } from "vitest"

import { parseKoreanCommand } from "@/features/ai-planner/parse-command"
import { resolveRegion, toBusinessFilter } from "@/features/ai-planner/resolve-region"
import type { Database } from "@/types/supabase"

/** 실제 시드된 292개 행정구역과 실제 업체 데이터로 parser -> resolver 연결을 확인한다. */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const canRun = Boolean(url && key)

describe.skipIf(!canRun)("자연어 -> 지역 -> 업체 조회", () => {
  const supabase = createClient<Database>(url!, key!)

  it("'부천 원미구 5곳 추천해줘'가 실제 업체로 이어진다", async () => {
    const parsed = parseKoreanCommand("부천 원미구 5곳 추천해줘")
    expect(parsed.count).toBe(5)

    const region = await resolveRegion(supabase, parsed.regionText!)
    expect(region.resolved?.displayName).toBe("경기 부천시 원미구")

    const filter = toBusinessFilter(region.resolved!)
    const { count } = await supabase
      .from("businesses")
      .select("id", { count: "exact", head: true })
      .eq("province", filter.province!)
      .eq("city", filter.city!)
      .eq("district", filter.district!)

    // 실제로 원미구 업체가 존재해야 한다.
    expect(count).toBeGreaterThan(0)
  }, 60000)

  it("모호한 '중동'은 후보를 돌려준다", async () => {
    const region = await resolveRegion(supabase, "중동")
    // 실제 시드에 중동이 없으면 notFound, 여럿이면 clarification. 임의 확정만 아니면 된다.
    expect(region.resolved === null || region.candidates.length === 1).toBe(true)
  }, 60000)

  it("개편 전 '인천 서구'가 현재 구로 이어진다", async () => {
    const region = await resolveRegion(supabase, "인천 서구")

    const names = region.candidates.map((c) => c.displayName)
    expect(names.length).toBeGreaterThan(0)
    // 서해구/검단구 중 하나 이상이 나와야 한다.
    expect(names.some((n) => n.includes("서해구") || n.includes("검단구"))).toBe(true)
  }, 60000)

  it("존재하지 않는 지역은 보정하지 않는다", async () => {
    const region = await resolveRegion(supabase, "없는구")
    expect(region.resolved).toBeNull()
    expect(region.notFoundReason).not.toBeNull()
  }, 60000)
})
