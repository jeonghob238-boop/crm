"use client"

import { naverMapSearchUrl, resolveNaviTarget } from "./map-links"

/**
 * 네이버지도 길안내를 실행한다.
 *
 * 앱 스킴(`nmap://`)은 앱이 없으면 아무 일도 일어나지 않고 오류도 나지 않는다.
 * 그래서 "실패했다"를 감지할 방법이 없다 — 스킴을 열고 잠시 뒤에도 페이지가 살아 있으면
 * 앱이 뜨지 않은 것으로 보고 웹으로 넘긴다. 앱이 떴다면 브라우저가 백그라운드로 가
 * `document.hidden`이 true가 되므로 그때는 넘기지 않는다.
 *
 * 스크립트 로드도, API 키도 필요 없다.
 */
export function startNaverNavi(business: {
  name: string
  latitude: number | null
  longitude: number | null
  address: string
}): void {
  const { appUrl, webUrl } = resolveNaviTarget(business)

  if (!appUrl) {
    window.open(webUrl, "_blank", "noopener,noreferrer")
    return
  }

  let switched = false
  const markSwitched = () => {
    if (document.hidden) switched = true
  }
  document.addEventListener("visibilitychange", markSwitched)

  // 앱 스킴 시도. 현재 탭을 이동시키면 앱이 없을 때 빈 화면이 남으므로 location.href를 쓴다.
  window.location.href = appUrl

  window.setTimeout(() => {
    document.removeEventListener("visibilitychange", markSwitched)
    if (switched || document.hidden) return
    window.open(webUrl, "_blank", "noopener,noreferrer")
  }, 1200)
}

/** 지도 보기. 좌표 유무와 무관하게 항상 열린다. */
export function openNaverMap(address: string): void {
  window.open(naverMapSearchUrl(address), "_blank", "noopener,noreferrer")
}
