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

/** 좌표가 있는 실제 업체로 동선을 만든다. */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const canRun = Boolean(url && key)

describe.skipIf(!canRun)("실제 좌표로 동선 생성", () => {
  const supabase = createClient<Database>(url!, key!)

  it("좌표 있는 실제 업체로 실행가능한 경로를 만든다", async () => {
    // 위와 같은 이유로 한 지역으로 좁힌다.
    const { data } = await supabase
      .from("businesses")
      .select("id, business_name, latitude, longitude, recommendation_score, score")
      .eq("province", "경기")
      .eq("city", "부천시")
      .not("latitude", "is", null)
      .not("longitude", "is", null)
      .limit(8)

    expect(data?.length ?? 0).toBeGreaterThan(0)

    const candidates: RouteCandidate[] = (data ?? []).map((row) => ({
      businessId: row.id,
      name: row.business_name,
      coordinate: { latitude: Number(row.latitude), longitude: Number(row.longitude) },
      value: row.recommendation_score > 0 ? row.recommendation_score : row.score,
      visitMinutes: 20,
      fixedWindow: null,
    }))

    const start = { latitude: 37.503, longitude: 126.766 }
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
    expect(result.stops.length).toBeGreaterThan(0)
    expect(result.finishMinute).toBeLessThanOrEqual(toMinuteOfDay("18:00"))

    // 사람이 읽을 수 있는 형태로 남긴다.
    const summary = result.stops
      .map((s) => `${s.sequence}. ${toTimeString(s.arrivalMinute)} ${s.name}`)
      .join(" | ")
    expect(summary.length).toBeGreaterThan(0)
    console.info(`동선: ${summary} (총 이동 ${result.totalTravelMinutes}분, 종료 ${toTimeString(result.finishMinute)})`)
  }, 60000)

  it("고정 약속을 넣어도 시간창을 지킨다", async () => {
    /**
     * 한 지역으로 좁힌다.
     *
     * 지오코딩 전에는 좌표가 있는 업체가 부천·인천 11건뿐이라 지역을 안 걸어도 가까웠지만,
     * 전국 11,770건이 좌표를 갖게 되자 서울~부산이 한 경로에 섞여 11시·15시 약속을
     * 지킬 수 없게 됐다(정당한 실패였다). 하루 동선은 원래 한 지역 안에서 도는 것이므로
     * 테스트도 그 전제를 명시한다.
     */
    const { data } = await supabase
      .from("businesses")
      .select("id, business_name, latitude, longitude, score")
      .eq("province", "경기")
      .eq("city", "부천시")
      .not("latitude", "is", null)
      .not("longitude", "is", null)
      .limit(6)

    const rows = data ?? []
    const candidates: RouteCandidate[] = rows.map((row, i) => ({
      businessId: row.id,
      name: row.business_name,
      coordinate: { latitude: Number(row.latitude), longitude: Number(row.longitude) },
      value: row.score,
      visitMinutes: 20,
      // 두 곳을 고정 약속으로 만든다.
      fixedWindow:
        i === 1
          ? { startMinute: toMinuteOfDay("11:00"), endMinute: toMinuteOfDay("11:30") }
          : i === 3
            ? { startMinute: toMinuteOfDay("15:00"), endMinute: toMinuteOfDay("15:30") }
            : null,
    }))

    const start = { latitude: 37.503, longitude: 126.766 }
    const points = [start, ...candidates.map((c) => c.coordinate), start]
    const matrix = await buildTravelMatrix(points, haversineTravelProvider)

    const result = optimizeRoute({
      start,
      end: start,
      workStartMinute: toMinuteOfDay("09:00"),
      workEndMinute: toMinuteOfDay("18:00"),
      lunch: null,
      maxStops: 8,
      candidates,
      travelSeconds: matrix.seconds,
    })

    expect(result.feasible).toBe(true)
    for (const stop of result.stops.filter((s) => s.isFixed)) {
      const isMorning = stop.arrivalMinute < toMinuteOfDay("12:00")
      const windowStart = isMorning ? toMinuteOfDay("11:00") : toMinuteOfDay("15:00")
      const windowEnd = isMorning ? toMinuteOfDay("11:30") : toMinuteOfDay("15:30")

      expect(stop.arrivalMinute).toBeGreaterThanOrEqual(windowStart)
      expect(stop.arrivalMinute).toBeLessThanOrEqual(windowEnd)
    }
  }, 60000)
})
