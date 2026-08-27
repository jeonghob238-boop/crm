import { createClient } from "@supabase/supabase-js"
import { describe, expect, it } from "vitest"

import {
  DEFAULT_NEW_WINDOW_DAYS,
  newWindowFilter,
  newWindowSince,
} from "@/features/businesses/new-window"
import type { Database } from "@/types/supabase"

/**
 * 대시보드 집계가 등록일로 실제로 좁혀지는지 확인한다.
 *
 * `.or()`를 두 번 체이닝하면 PostgREST가 두 그룹을 AND로 묶는다고 가정하고 있다.
 * 그 가정이 틀리면 조용히 10만 건이 다시 세어지므로 실제 DB로 검증한다.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const canRun = Boolean(url && key)

const REGION_FILTER = "province.in.(인천),and(province.eq.경기,city.eq.부천시)"

describe.skipIf(!canRun)("대시보드 집계", () => {
  const supabase = createClient<Database>(url!, key!)

  async function countWith(filters: (q: never) => never): Promise<number> {
    void filters
    return 0
  }
  void countWith

  it("등록일 조건이 실제로 건수를 줄인다", async () => {
    const { data: ws } = await supabase.from("workspaces").select("id").limit(1).single()
    const workspaceId = ws!.id
    const since = newWindowSince(DEFAULT_NEW_WINDOW_DAYS)

    const base = () =>
      supabase
        .from("businesses")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", workspaceId)
        .is("deleted_at", null)

    const { count: withoutDate } = await base().neq("grade", "EXCLUDED").or(REGION_FILTER)
    const { count: withDate } = await base()
      .neq("grade", "EXCLUDED")
      .or(REGION_FILTER)
      .or(newWindowFilter(since))

    expect(withoutDate ?? 0).toBeGreaterThan(0)
    // 등록일 조건이 실제로 걸려야 한다. 같다면 두 .or()가 AND로 묶이지 않은 것이다.
    expect(withDate ?? 0).toBeLessThan(withoutDate ?? 0)
  }, 60000)

  it("지역 조건도 함께 유지된다 (AND로 묶인다)", async () => {
    const { data: ws } = await supabase.from("workspaces").select("id").limit(1).single()
    const workspaceId = ws!.id
    const since = newWindowSince(DEFAULT_NEW_WINDOW_DAYS)

    // 지역+등록일로 좁힌 결과의 표본을 직접 확인한다.
    const { data } = await supabase
      .from("businesses")
      .select("province, city, opened_at, business_start_date")
      .eq("workspace_id", workspaceId)
      .is("deleted_at", null)
      .neq("grade", "EXCLUDED")
      .or(REGION_FILTER)
      .or(newWindowFilter(since))
      .limit(50)

    expect((data ?? []).length).toBeGreaterThan(0)

    for (const row of data ?? []) {
      // 지역 조건
      const inRegion = row.province === "인천" || (row.province === "경기" && row.city === "부천시")
      expect(inRegion, `지역 밖: ${row.province} ${row.city}`).toBe(true)

      // 등록일 조건
      const effective = row.business_start_date ?? row.opened_at
      expect(effective, "기준일이 없다").not.toBeNull()
      expect(effective! >= since, `${effective} < ${since}`).toBe(true)
    }
  }, 60000)

  it("콜 대기열이 전체 업체 수보다 훨씬 작다", async () => {
    const { data: ws } = await supabase.from("workspaces").select("id").limit(1).single()
    const workspaceId = ws!.id
    const since = newWindowSince(DEFAULT_NEW_WINDOW_DAYS)

    const { count: total } = await supabase
      .from("businesses")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)

    const { count: queue } = await supabase
      .from("businesses")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .is("deleted_at", null)
      .eq("do_not_call", false)
      .in("lead_status", ["NEW", "CALL_QUEUED", "CALLING", "HOLD"])
      .not("phone_normalized", "is", null)
      .or(REGION_FILTER)
      .or(newWindowFilter(since))

    // 10만 건이 그대로 세어지던 문제의 회귀 방지.
    expect(queue ?? 0).toBeLessThan((total ?? 0) / 10)
    console.info(`콜 대기열 ${queue}건 / 전체 ${total}건`)
  }, 60000)
})
