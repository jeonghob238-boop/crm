/**
 * 지오코딩 제공자.
 *
 * 지도 보기·길찾기는 네이버 URL 스킴으로 처리해 키가 필요 없지만(`lib/naver/map-links.ts`),
 * **주소 -> 좌표 변환은 키가 필요하다.** 좌표가 있어야 §12 동선 최적화가 동작한다.
 *
 * 제공자는 네이버 하나다. 카카오 경로는 지도·내비를 네이버로 옮기면서 함께 제거했다 —
 * 쓰지 않는 두 번째 제공자를 남겨두면 어느 쪽 좌표가 저장됐는지 추적해야 하고,
 * 두 서비스의 주소 해석이 달라 길찾기 결과와 어긋날 여지가 생긴다.
 *
 * 키가 없으면 null을 돌려주고, 호출부는 FAILED로 저장하되 업체는 버리지 않는다
 * (PRODUCT_SPEC.md 7.3). 나중에 키를 넣으면 "좌표 재계산"으로 다시 시도할 수 있다.
 */

import { geocodeAddressViaNaver } from "@/lib/naver/geocode"

export interface GeocodeResult {
  latitude: number
  longitude: number
  provider: "NAVER"
}

export type GeocodeProviderName = "NAVER" | null

/** 제공자가 설정돼 있는지. 진단 화면에서 값 노출 없이 상태만 보여줄 때 쓴다. */
export function configuredGeocodeProvider(): GeocodeProviderName {
  if (process.env.NAVER_MAP_CLIENT_ID && process.env.NAVER_MAP_CLIENT_SECRET) return "NAVER"
  return null
}

export async function geocodeAddress(address: string): Promise<GeocodeResult | null> {
  const naver = await geocodeAddressViaNaver(address)
  if (!naver) return null

  return { latitude: naver.latitude, longitude: naver.longitude, provider: "NAVER" }
}
