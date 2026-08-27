import { createClient } from "@supabase/supabase-js"
import { describe, expect, it } from "vitest"

import {
  optimizeRoute,
  toMinuteOfDay,
  toTimeString,
  type RouteCandidate,
} from "@/features/routing/optimize-route"
import { buildTravelMatrix, haversineTravelProvider } from "@/features/routing/travel-time"
import type { Database } from "@/types/supabase"

/** 지오코딩된 실제 부천·인천 업체로 동선을 만든다. */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const canRun = Boolean(url && key)

describe.skipIf(!canRun)("지오코딩된 실제 업체로 동선", () => {
  const supabase = createClient<Database>(url!, key!)

  it("부천 A/B등급 8곳으로 실행가능한 동선을 만든다", async () => {
    const { data } = await supabase
      .from("businesses")
      .select("id, business_name, latitude, longitude, score, address_raw")
      .eq("province", "경기")
      .eq("city", "부천시")
      .in("grade", ["A", "B"])
      .not("latitude", "is", null)
      .order("score", { ascending: false })
      .limit(8)

    const rows = data ?? []
    expect(rows.length).toBeGreaterThan(0)

    const candidates: RouteCandidate[] = rows.map((row) => ({
      businessId: row.id,
      name: row.business_name,
      coordinate: { latitude: Number(row.latitude), longitude: Number(row.longitude) },
      value: row.score,
      visitMinutes: 20,
      fixedWindow: null,
    }))

    const start = candidates[0].coordinate
    const points = [start, ...candidates.map((c) => c.coordinate), start]
    const matrix = await buildTravelMatrix(points, haversineTravelProvider)

    const result = optimizeRoute({
      start,
      end: start,
      workStartMinute: toMinuteOfDay("09:00"),
      workEndMinute: toMinuteOfDay("18:00"),
      lunch: { startMinute: toMinuteOfDay("12:00"), endMinute: toMinuteOfDay("13:00") },
      maxStops: 8,
      candidates,
      travelSeconds: matrix.seconds,
    })

    expect(result.feasible).toBe(true)
    // 좌표가 있으므로 좌표 부족으로 제외되는 업체가 없어야 한다.
    expect(result.excluded.filter((e) => e.reason === "NO_COORDINATE")).toHaveLength(0)

    console.info(
      `부천 동선: ${result.stops.map((s) => `${s.sequence}.${toTimeString(s.arrivalMinute)} ${s.name}`).join(" | ")}` +
        ` (이동 ${result.totalTravelMinutes}분, 종료 ${toTimeString(result.finishMinute)})`,
    )
  }, 60000)

  it("좌표가 충분히 확보되어 실제 동선 규모가 나온다", async () => {
    const { count } = await supabase
      .from("businesses")
      .select("id", { count: "exact", head: true })
      .not("latitude", "is", null)

    // 지오코딩 전에는 11건뿐이었다.
    expect(count ?? 0).toBeGreaterThan(500)
  }, 60000)
})
