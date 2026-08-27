/**
 * 네이버지도 연동 (URL 스킴 방식).
 *
 * **지도 보기와 길안내 실행에 API 키가 전혀 필요 없다.** URL만 열면 된다.
 * 그래서 이 모듈은 어떤 키 설정 없이도 동작한다.
 *
 * 다만 네이버 API 중에서도 **좌표 변환(지오코딩)과 경로 탐색은 NAVER Cloud Platform 키가 필요하다.**
 * 그건 별개 문제이며, 이 모듈은 관여하지 않는다.
 *
 * 참고:
 * - 모바일 앱 스킴: https://guide.ncloud-docs.com/docs/naveropenapiv3-maps-url-scheme
 * - 웹 지도: https://map.naver.com
 */

/** 앱 스킴에 넘길 호출자 식별값. 네이버 문서가 필수로 요구한다. */
const APP_NAME = "com.elbetarget.crm"

/**
 * 좌표로 길안내를 시작하는 앱 스킴.
 *
 * 네이버지도 앱이 설치되어 있으면 목적지가 설정된 채로 열린다.
 * `dname`은 도착지 표시명이라 비우면 안 된다 — 비면 앱이 좌표만 보여줘 사용자가 어디인지 모른다.
 */
export function naverNaviAppUrl(params: {
  name: string
  latitude: number
  longitude: number
}): string {
  const query = new URLSearchParams({
    dlat: String(params.latitude),
    dlng: String(params.longitude),
    dname: params.name,
    appname: APP_NAME,
  })

  return `nmap://route/car?${query.toString()}`
}

/**
 * 좌표 기반 웹 길찾기. 앱이 없을 때의 fallback이다.
 *
 * 네이버지도 웹 경로 URL은 `출발지/도착지` 좌표를 경로 세그먼트로 받는다.
 * 출발지는 비워 두면 사용자의 현재 위치를 쓰도록 되어 있다.
 */
export function naverDirectionsWebUrl(params: {
  name: string
  latitude: number
  longitude: number
}): string {
  const destination = `${params.longitude},${params.latitude},${encodeURIComponent(params.name)}`
  return `https://map.naver.com/p/directions/-/${destination}/-/car`
}

/**
 * 주소 검색. 좌표가 없는 업체의 지도 보기이자 길찾기 fallback이다.
 *
 * 방금 적재한 QDB 데이터 10만 건에는 좌표가 없다(지오코딩 미실행). 그 업체들은
 * 이 경로로만 지도를 열 수 있으므로, 좌표 유무와 무관하게 항상 동작해야 한다.
 */
export function naverMapSearchUrl(query: string): string {
  return `https://map.naver.com/p/search/${encodeURIComponent(query)}`
}

/**
 * 길안내에 쓸 URL을 고른다.
 *
 * 좌표가 있으면 앱 스킴을 우선한다. 현장에서는 웹 지도보다 앱 길안내가 훨씬 쓸모 있다.
 * 좌표가 없으면 주소 검색으로 내린다 — 아무것도 안 하는 것보다 낫다.
 */
export function resolveNaviTarget(business: {
  name: string
  latitude: number | null
  longitude: number | null
  address: string
}): { appUrl: string | null; webUrl: string } {
  if (business.latitude !== null && business.longitude !== null) {
    const coordinates = {
      name: business.name,
      latitude: business.latitude,
      longitude: business.longitude,
    }
    return {
      appUrl: naverNaviAppUrl(coordinates),
      webUrl: naverDirectionsWebUrl(coordinates),
    }
  }

  return { appUrl: null, webUrl: naverMapSearchUrl(business.address) }
}
