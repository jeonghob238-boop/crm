/**
 * 이동시간 provider.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md §12.4, §12.5, §12.6
 *
 * 경로엔진은 이 인터페이스만 안다. 실제 도로 이동시간 API가 붙어도 최적화 로직은 바뀌지 않는다.
 *
 * 지금은 도로 API 키가 없어 직선거리 fallback만 동작한다. §12.6이 이를 허용하되
 * **반드시 화면에 그 사실을 표시하라**고 요구하므로, 결과에 `isFallback`을 실어 보낸다.
 * 이 값을 무시하고 "최적 동선"이라고 표시하면 §12.6 위반이다.
 */

import { haversineMeters } from "@/features/public-data/identity-match"

export type Coordinate = {
  latitude: number
  longitude: number
}

export type TravelEstimate = {
  seconds: number
  meters: number
  /** true면 실시간 도로 이동시간이 아니라 직선거리 추정이다(§12.6). */
  isFallback: boolean
}

export interface TravelTimeProvider {
  readonly name: string
  /** 여러 구간을 한 번에 요청한다. 도로 API는 호출한도가 있어 묶어 보내야 한다(§12.4). */
  estimate(pairs: readonly [Coordinate, Coordinate][]): Promise<TravelEstimate[]>
}

/**
 * 도심 평균 주행속도 가정.
 *
 * 직선거리를 그대로 쓰면 실제 도로 거리보다 짧게 나온다. 한국 도심의 우회율은
 * 대략 1.3배로 알려져 있어 그만큼 보정한다. 정확한 값이 아니라 **보수적인 추정**이며,
 * 이 값으로 만든 경로를 "최적"이라고 부르지 않는 것이 §12.6의 요구다.
 */
const URBAN_DETOUR_FACTOR = 1.3
const URBAN_SPEED_KMH = 22

/** §12.6 fallback: 직선거리 기반 임시 추정. 키 없이도 경로엔진을 돌릴 수 있게 한다. */
export const haversineTravelProvider: TravelTimeProvider = {
  name: "HAVERSINE_FALLBACK",

  async estimate(pairs) {
    return pairs.map(([from, to]) => {
      const straight = haversineMeters(from, to) ?? 0
      const meters = straight * URBAN_DETOUR_FACTOR
      const seconds = (meters / 1000 / URBAN_SPEED_KMH) * 3600

      return { seconds: Math.round(seconds), meters: Math.round(meters), isFallback: true }
    })
  },
}

/** 좌표 쌍을 캐시 key로 만든다(§12.5). 소수점을 잘라 미세한 차이로 캐시가 갈라지지 않게 한다. */
export function travelCacheKey(from: Coordinate, to: Coordinate, timeBucket: string): string {
  const round = (value: number) => value.toFixed(5)
  return `${round(from.latitude)},${round(from.longitude)}|${round(to.latitude)},${round(to.longitude)}|${timeBucket}`
}

/** §12.5: 시간대 bucket. 출퇴근 시간대의 이동시간이 크게 다르므로 캐시를 나눈다. */
export function timeBucketOf(date: Date): string {
  const hour = date.getHours()
  if (hour >= 7 && hour < 10) return "MORNING_PEAK"
  if (hour >= 17 && hour < 20) return "EVENING_PEAK"
  if (hour >= 10 && hour < 17) return "MIDDAY"
  return "OFFPEAK"
}

/**
 * 모든 구간의 이동시간을 미리 구해 조회표로 만든다.
 *
 * 최적화는 같은 구간을 수십 번 다시 묻는다(2-opt·swap마다). 매번 provider를 부르면
 * 도로 API 호출한도를 즉시 소진하므로, 한 번만 묶어 요청하고 메모리에서 재사용한다(§12.4).
 */
export async function buildTravelMatrix(
  points: readonly Coordinate[],
  provider: TravelTimeProvider,
): Promise<{ seconds: number[][]; isFallback: boolean }> {
  const size = points.length
  const pairs: [Coordinate, Coordinate][] = []
  const index: [number, number][] = []

  for (let from = 0; from < size; from++) {
    for (let to = 0; to < size; to++) {
      if (from === to) continue
      pairs.push([points[from], points[to]])
      index.push([from, to])
    }
  }

  const estimates = pairs.length > 0 ? await provider.estimate(pairs) : []

  const seconds: number[][] = Array.from({ length: size }, () => new Array<number>(size).fill(0))
  let isFallback = false

  estimates.forEach((estimate, i) => {
    const [from, to] = index[i]
    seconds[from][to] = estimate.seconds
    if (estimate.isFallback) isFallback = true
  })

  return { seconds, isFallback }
}
