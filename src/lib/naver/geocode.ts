/**
 * 네이버 지오코딩 (NAVER Cloud Platform Maps Geocoding API).
 *
 * 지도 보기·길찾기는 URL 스킴이라 키가 필요 없지만(`map-links.ts`),
 * **주소를 좌표로 바꾸는 것은 키가 필요하다.**
 *
 * 좌표가 필요한 이유는 §12 동선 최적화다. 좌표 없이는 방문 순서를 계산할 수 없다.
 * (HIRA 수집 데이터는 소스가 좌표를 주므로 지오코딩이 필요 없고,
 *  QDB 업로드 데이터는 좌표가 없어 이 경로를 탄다.)
 *
 * 키는 NCP 콘솔 > AI·NAVER API > Maps > Geocoding 신청 후 발급된다.
 * 서버 전용이며 `NEXT_PUBLIC_`을 붙이지 않는다.
 *
 * 키 미설정·인증 실패·요청 실패·결과 없음은 모두 null을 반환한다.
 * 호출부가 FAILED로 저장하되 업체 자체는 버리지 않는다(PRODUCT_SPEC.md 7.3).
 */

import { buildNcpHeaders, readNcpCredentials } from "./ncp-auth"

export interface NaverGeocodeResult {
  latitude: number
  longitude: number
  raw: unknown
}

interface NaverGeocodeResponse {
  status?: string
  addresses?: Array<{ x: string; y: string; roadAddress?: string; jibunAddress?: string }>
}

const ENDPOINT = "https://maps.apigw.ntruss.com/map-geocode/v2/geocode"

export async function geocodeAddressViaNaver(address: string): Promise<NaverGeocodeResult | null> {
  const credentials = readNcpCredentials()
  if (!credentials) return null

  const url = `${ENDPOINT}?query=${encodeURIComponent(address)}`

  let response: Response
  try {
    response = await fetch(url, {
      // 키 종류(Application vs IAM)에 따라 인증 방식이 다르다. ncp-auth가 판별해 헤더를 만든다.
      headers: buildNcpHeaders({ method: "GET", url, credentials }),
      signal: AbortSignal.timeout(5000),
    })
  } catch {
    return null
  }

  if (!response.ok) return null

  const body = (await response.json().catch(() => null)) as NaverGeocodeResponse | null
  const first = body?.addresses?.[0]
  if (!first) return null

  // 네이버는 x=경도, y=위도 순서다. 뒤집으면 좌표가 엉뚱한 곳을 가리킨다.
  const longitude = Number(first.x)
  const latitude = Number(first.y)
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return null

  return { latitude, longitude, raw: first }
}
