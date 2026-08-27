/**
 * 캐시를 붙인 실도로 이동시간 provider.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md §12.4, §12.5, §12.6
 *
 * NCP Directions는 1:1만 지원해 N개 지점이면 N×(N-1) 호출이 든다(8곳이면 90회).
 * 그래서 세 겹으로 막는다.
 *
 *   1. `travel_time_cache` 조회 — 24시간 TTL, 시간대 bucket별(§12.5)
 *   2. 호출 예산(budget) — 예산을 넘는 구간은 API를 부르지 않는다
 *   3. 직선거리 fallback — 캐시도 예산도 없는 구간
 *
 * fallback이 **하나라도** 섞이면 결과 전체를 `isFallback`으로 표시한다.
 * §12.6이 부정확한 경로를 "최적 동선"이라 부르지 말라고 요구하므로, 부분적으로만
 * 정확한 경로를 정확한 것처럼 보여주면 안 된다.
 */

import type { SupabaseClient } from "@supabase/supabase-js"

import { fetchDrivingTime } from "@/lib/naver/directions"
import type { Database } from "@/types/supabase"

import { haversineMeters } from "@/features/public-data/identity-match"

import {
  haversineTravelProvider,
  timeBucketOf,
  travelCacheKey,
  type TravelEstimate,
  type TravelTimeProvider,
} from "./travel-time"

/** §12.5: 이동시간 TTL 기본 24시간. */
const CACHE_TTL_MS = 24 * 60 * 60 * 1000

/**
 * 한 번의 경로 생성에서 허용할 최대 API 호출 수.
 *
 * 8곳 동선의 전체 매트릭스는 90쌍이라 여유롭게 잡았다. 이보다 큰 요청은
 * 남는 구간을 직선거리로 채우고 그 사실을 표시한다 — 조용히 잘라내면
 * 사용자는 실도로 기준인 줄 안다.
 */
const DEFAULT_CALL_BUDGET = 120

/** 동시 호출 수. 한도를 무시한 병렬요청은 §6.4가 금지한다. */
const CONCURRENCY = 4

/**
 * 이 거리 안이면 같은 지점으로 본다.
 *
 * 출발지를 첫 방문지와 같은 좌표로 잡거나, 같은 건물에 업체가 둘 있으면
 * 출발=도착인 경로 요청이 생긴다. Directions API는 이걸 실패로 돌려주고,
 * 그러면 결과 전체가 fallback으로 표시되어 실도로 시간을 쓰고도
 * "거리 기준 임시 동선"이라는 잘못된 경고가 뜬다(실제로 관측했다).
 * 이런 쌍은 API를 부르지 않고 0초로 처리한다 — 호출도 아낀다.
 */
const SAME_POINT_METERS = 15

export type NaverTravelProviderOptions = {
  supabase: SupabaseClient<Database>
  callBudget?: number
  now?: Date
}

export function createNaverTravelProvider(options: NaverTravelProviderOptions): TravelTimeProvider {
  const now = options.now ?? new Date()
  const budget = options.callBudget ?? DEFAULT_CALL_BUDGET
  const bucket = timeBucketOf(now)

  return {
    name: "NAVER_DIRECTIONS",

    async estimate(pairs) {
      const results = new Array<TravelEstimate | null>(pairs.length).fill(null)
      const keys = pairs.map(([from, to]) => travelCacheKey(from, to, bucket))

      // ── 1. 캐시 조회
      const uniqueKeys = [...new Set(keys)]
      const cached = new Map<string, { seconds: number; meters: number }>()

      // .in()은 GET 쿼리라 URI 길이 제한이 있어 나눠 조회한다.
      for (let i = 0; i < uniqueKeys.length; i += 100) {
        const { data } = await options.supabase
          .from("travel_time_cache")
          .select("cache_key, duration_seconds, distance_meters")
          .in("cache_key", uniqueKeys.slice(i, i + 100))
          .gt("expires_at", now.toISOString())

        for (const row of data ?? []) {
          cached.set(row.cache_key, {
            seconds: row.duration_seconds,
            meters: row.distance_meters,
          })
        }
      }

      const misses: number[] = []
      keys.forEach((key, index) => {
        // 같은 지점끼리는 API를 부르지 않는다. 부르면 실패하고 전체가 fallback이 된다.
        const [from, to] = pairs[index]
        const distance = haversineMeters(from, to)
        if (distance !== null && distance <= SAME_POINT_METERS) {
          results[index] = { seconds: 0, meters: Math.round(distance), isFallback: false }
          return
        }

        const hit = cached.get(key)
        if (hit) results[index] = { ...hit, isFallback: false }
        else misses.push(index)
      })

      // ── 2. 예산 안에서만 API 호출
      const toFetch = misses.slice(0, budget)

      const fetched: { key: string; index: number; result: { seconds: number; meters: number } }[] = []

      for (let i = 0; i < toFetch.length; i += CONCURRENCY) {
        const slice = toFetch.slice(i, i + CONCURRENCY)
        const batch = await Promise.all(
          slice.map(async (index) => {
            const [from, to] = pairs[index]
            const result = await fetchDrivingTime(from, to)
            return { index, result }
          }),
        )

        for (const item of batch) {
          if (item.result) {
            results[item.index] = { ...item.result, isFallback: false }
            fetched.push({ key: keys[item.index], index: item.index, result: item.result })
          }
        }
      }

      // ── 3. 캐시에 저장
      if (fetched.length > 0) {
        const expiresAt = new Date(now.getTime() + CACHE_TTL_MS).toISOString()
        // 같은 key가 여러 번 나올 수 있어 중복을 제거한다. upsert가 같은 배치 안의 중복을 싫어한다.
        const rows = new Map<string, Database["public"]["Tables"]["travel_time_cache"]["Insert"]>()

        for (const item of fetched) {
          const [from, to] = pairs[item.index]
          rows.set(item.key, {
            cache_key: item.key,
            origin_latitude: from.latitude,
            origin_longitude: from.longitude,
            destination_latitude: to.latitude,
            destination_longitude: to.longitude,
            time_bucket: bucket,
            provider: "NAVER_DIRECTIONS",
            duration_seconds: item.result.seconds,
            distance_meters: item.result.meters,
            expires_at: expiresAt,
          })
        }

        await options.supabase
          .from("travel_time_cache")
          .upsert([...rows.values()], { onConflict: "cache_key" })
      }

      // ── 4. 남은 구간은 직선거리로 채운다(§12.6)
      const stillMissing = results
        .map((value, index) => (value === null ? index : -1))
        .filter((index) => index >= 0)

      if (stillMissing.length > 0) {
        const fallbacks = await haversineTravelProvider.estimate(
          stillMissing.map((index) => pairs[index]),
        )
        stillMissing.forEach((index, i) => {
          results[index] = fallbacks[i]
        })
      }

      return results.map((value) => value ?? { seconds: 0, meters: 0, isFallback: true })
    },
  }
}

/** 좌표 목록의 매트릭스를 만드는 데 필요한 호출 수. 예산 판단에 쓴다. */
export function requiredCallCount(pointCount: number): number {
  return Math.max(0, pointCount * (pointCount - 1))
}

export { DEFAULT_CALL_BUDGET }
