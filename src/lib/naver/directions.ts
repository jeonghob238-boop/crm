/**
 * NCP Directions 5 — 실시간 도로 이동시간.
 * docs/Elevator_Target_CRM_Claude_Code_Spec_v2.1_AiPlanner_Mobile.md §12.4, §12.6
 *
 * ── 실호출로 확인한 계약 ────────────────────────────────────────────
 * 엔드포인트: https://maps.apigw.ntruss.com/map-direction/v1/driving
 * 파라미터:   start=경도,위도  goal=경도,위도  option=trafast
 * 응답:       route.trafast[0].summary.duration (밀리초), .distance (미터)
 *
 * **1:1만 지원한다.** `goal`에 콜론으로 목적지를 여러 개 줘도 경로가 하나만 돌아온다
 * (직접 호출해 확인했다 — 문서만 보고 1:N을 가정하면 조용히 틀린 이동시간을 쓰게 된다).
 * 따라서 N개 지점의 매트릭스는 N×(N-1) 호출이 필요하고, 캐시가 필수다.
 * ────────────────────────────────────────────────────────────
 */

import { buildNcpHeaders, readNcpCredentials } from "./ncp-auth"

const ENDPOINT = "https://maps.apigw.ntruss.com/map-direction/v1/driving"

export type DirectionsResult = {
  seconds: number
  meters: number
}

type DirectionsResponse = {
  code?: number
  message?: string
  route?: Record<string, Array<{ summary?: { duration?: number; distance?: number } }>>
}

/**
 * 한 구간의 실제 도로 이동시간을 구한다.
 * 실패하면 null. 호출부가 직선거리 fallback으로 내려가고 그 사실을 화면에 표시한다(§12.6).
 */
export async function fetchDrivingTime(
  origin: { latitude: number; longitude: number },
  destination: { latitude: number; longitude: number },
): Promise<DirectionsResult | null> {
  const credentials = readNcpCredentials()
  if (!credentials) return null

  const params = new URLSearchParams({
    start: `${origin.longitude},${origin.latitude}`,
    goal: `${destination.longitude},${destination.latitude}`,
    // trafast = 실시간 빠른길. 영업 방문 동선에는 실제 소요시간이 중요하다.
    option: "trafast",
  })
  const url = `${ENDPOINT}?${params.toString()}`

  let response: Response
  try {
    response = await fetch(url, {
      headers: buildNcpHeaders({ method: "GET", url, credentials }),
      signal: AbortSignal.timeout(8000),
    })
  } catch {
    return null
  }

  if (!response.ok) return null

  const body = (await response.json().catch(() => null)) as DirectionsResponse | null
  // code 0이 성공이다. 경로를 못 찾으면 0이 아닌 코드가 온다.
  if (!body || body.code !== 0) return null

  // option에 따라 키가 trafast/tracomfort/traoptimal로 달라진다. 무엇이 오든 첫 경로를 쓴다.
  const firstRoute = Object.values(body.route ?? {})[0]?.[0]
  const durationMs = firstRoute?.summary?.duration
  const distanceM = firstRoute?.summary?.distance

  if (typeof durationMs !== "number" || typeof distanceM !== "number") return null

  return { seconds: Math.round(durationMs / 1000), meters: Math.round(distanceM) }
}
