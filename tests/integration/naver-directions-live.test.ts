import { createClient } from "@supabase/supabase-js"
import { describe, expect, it } from "vitest"

import { createNaverTravelProvider } from "@/features/routing/naver-travel-provider"
import { buildTravelMatrix, haversineTravelProvider } from "@/features/routing/travel-time"
import { optimizeRoute, toMinuteOfDay, toTimeString, type RouteCandidate } from "@/features/routing/optimize-route"
import type { Database } from "@/types/supabase"

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const hasNaver = Boolean(process.env.NAVER_MAP_CLIENT_ID && process.env.NAVER_MAP_CLIENT_SECRET)
const canRun = Boolean(url && key && hasNaver)

describe.skipIf(!canRun)("실도로 이동시간", () => {
  const supabase = createClient<Database>(url!, key!)

  it("직선거리 fallback이 아닌 실제 도로 시간을 쓴다", async () => {
    const { data } = await supabase
      .from("businesses")
      .select("id, business_name, latitude, longitude, score")
      .eq("province", "경기").eq("city", "부천시")
      .not("latitude", "is", null)
      .order("score", { ascending: false })
      .limit(4)

    const rows = data ?? []
    expect(rows.length).toBeGreaterThan(1)

    const points = rows.map((r) => ({ latitude: Number(r.latitude), longitude: Number(r.longitude) }))

    const provider = createNaverTravelProvider({ supabase })
    const real = await buildTravelMatrix(points, provider)
    const straight = await buildTravelMatrix(points, haversineTravelProvider)

    // 실도로가 성공하면 fallback 플래그가 꺼져 있어야 한다.
    expect(real.isFallback).toBe(false)

    // 실제 도로 시간은 직선거리 추정과 다르다. 같다면 fallback을 쓰고 있다는 뜻이다.
    const differs = points.some((_, i) =>
      points.some((__, j) => i !== j && real.seconds[i][j] !== straight.seconds[i][j]),
    )
    expect(differs).toBe(true)

    console.info(
      `실도로 vs 직선: ${real.seconds[0][1]}초 vs ${straight.seconds[0][1]}초 (${rows[0].business_name} → ${rows[1].business_name})`,
    )
  }, 120000)

  it("두 번째 호출은 캐시를 쓴다", async () => {
    const { data } = await supabase
      .from("businesses")
      .select("latitude, longitude")
      .eq("province", "경기").eq("city", "부천시")
      .not("latitude", "is", null)
      .limit(3)

    const points = (data ?? []).map((r) => ({ latitude: Number(r.latitude), longitude: Number(r.longitude) }))

    const provider = createNaverTravelProvider({ supabase })
    await buildTravelMatrix(points, provider)

    // 예산을 0으로 줘도 캐시가 있으면 실도로 값이 나온다.
    const noBudget = createNaverTravelProvider({ supabase, callBudget: 0 })
    const second = await buildTravelMatrix(points, noBudget)

    expect(second.isFallback).toBe(false)
  }, 120000)

  it("실도로 시간으로 만든 동선이 실행가능하다", async () => {
    const { data } = await supabase
      .from("businesses")
      .select("id, business_name, latitude, longitude, score")
      .eq("province", "경기").eq("city", "부천시")
      .not("latitude", "is", null)
      .order("score", { ascending: false })
      .limit(5)

    const candidates: RouteCandidate[] = (data ?? []).map((r) => ({
      businessId: r.id,
      name: r.business_name,
      coordinate: { latitude: Number(r.latitude), longitude: Number(r.longitude) },
      value: r.score,
      visitMinutes: 20,
      fixedWindow: null,
    }))

    const start = candidates[0].coordinate
    const points = [start, ...candidates.map((c) => c.coordinate), start]
    const matrix = await buildTravelMatrix(points, createNaverTravelProvider({ supabase }))

    const result = optimizeRoute({
      start, end: start,
      workStartMinute: toMinuteOfDay("09:00"),
      workEndMinute: toMinuteOfDay("18:00"),
      lunch: { startMinute: toMinuteOfDay("12:00"), endMinute: toMinuteOfDay("13:00") },
      maxStops: 5, candidates, travelSeconds: matrix.seconds,
    })

    expect(result.feasible).toBe(true)
    expect(matrix.isFallback).toBe(false)
    console.info(
      `실도로 동선: ${result.stops.map((s) => `${s.sequence}.${toTimeString(s.arrivalMinute)} ${s.name}`).join(" | ")} (이동 ${result.totalTravelMinutes}분)`,
    )
  }, 180000)
})
